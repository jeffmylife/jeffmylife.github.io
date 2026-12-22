const m = @import("math.zig");
const Vec = m.Vec;
const v = m.v;
const Player = @import("pilgrim.zig").Player;
const Saint = @import("saint.zig").Saint;
const fx = @import("effects.zig");
const cloth = @import("drapery.zig");

pub const Outcome = enum { fighting, victory, defeat };
pub const Kind = enum { flame, ice, lightning, shock, spear, disc, reflected };
pub const Shot = extern struct {
    kind: f32 = 0,
    pos: Vec = .{},
    vel: Vec = .{},
    age: f32 = 0,
    limit: f32 = 0,
    power: f32 = 0,
};

pub const World = struct {
    player: Player = .{},
    boss: Saint = .{},
    shots: [32]Shot = @splat(.{}),
    fx: fx.Effects = .{},
    cloak: cloth.Mantle = .{},
    mantle: cloth.Mantle = .{},
    vestments: cloth.Vestments = .{},
    chain: [3]cloth.Chain = @splat(.{}),
    fans: @import("plumes.zig").Fans = .{},
    rng: m.Random = .{},
    time: f32 = 0,
    outcome: Outcome = .fighting,
    ended: f32 = 0,
    frozen: f32 = 0,
    hits: u32 = 0,
    wound: @import("saint.zig").Move = .stalk,
    deflects: u32 = 0,
    evades: u32 = 0,
    input: u32 = 0,
    pending: u32 = 0,

    pub fn init(self: *World, mage: bool, seed: u32) void {
        self.* = .{};
        self.player.mage = mage;
        if (mage) self.player.angle = -1.15;
        self.rng.seed = seed | 1;
        self.player.pose(self);
        self.boss.pose();
        self.fabric();
    }
    pub fn emit(self: *World, cue: fx.Cue, pos: Vec, value: f32) void {
        self.fx.emit(cue, pos, value);
    }
    pub fn spawn(self: *World, kind: Kind, p: Vec, velocity: Vec, limit: f32, power: f32) void {
        for (&self.shots) |*s| {
            if (s.limit <= 0) {
                s.* = .{ .kind = m.tag(kind), .pos = p, .vel = velocity, .limit = limit, .power = power };
                break;
            }
        }
    }
    pub fn waves(self: *World, origin: Vec) void {
        self.spawn(.shock, origin.at(-18), v(493, 0, 0), 3.87, 23);
        self.emit(.wave, origin, 1);
    }
    fn moveShots(self: *World) void {
        const b = &self.boss;
        const p = &self.player;
        for (&self.shots) |*shot| {
            if (shot.limit <= 0) continue;
            const kind: Kind = @enumFromInt(@as(u32, @intFromFloat(shot.kind)));
            shot.age += m.dt;
            const prev = shot.pos;
            if (kind != .shock) shot.pos = prev.add(shot.vel.mul(m.dt));
            const here = shot.pos;
            const done = shot.age >= shot.limit;
            switch (kind) {
                .flame, .ice, .reflected => {
                    if (m.distance(here, b.body.hip.add(m.down.mul(60)), b.body.head) < 65 + shot.power * 6) {
                        const ice = kind == .ice;
                        const turned = kind == .reflected;
                        const dmg = if (turned) 106 else if (ice) @as(f32, 51) else 24 + shot.power * 58;
                        b.hit(self, dmg, if (turned) 68 else if (ice) 28 else 6 + 17 * shot.power, here, if (ice) .ice else if (turned) .steel else .flame);
                        shot.limit = 0;
                    }
                },
                .lightning => {
                    if (done) {
                        self.emit(.storm, here, 1);
                        if (here.planar(b.pos) < 130) {
                            const chilled = b.chill > 0;
                            b.hit(self, if (chilled) 144 else 96, if (chilled) 52 else 30, b.body.hip, .storm);
                            if (chilled) {
                                self.emit(.shatter, b.body.neck, 1);
                                b.chill = 0;
                            }
                        }
                    }
                },
                .spear => {
                    // A stationary floor seal gives the entire warning. The blade
                    // has a single damage instant, then is scenery only.
                    if (done) {
                        self.emit(.spear, here, 1);
                        if (p.pos.planar(here) <= 65 and p.hit(self, shot.power, p.pos.sub(here).flat().unit(), .magic) == .wounded) {
                            self.wound = .litany;
                        }
                    }
                },
                .shock, .disc => {
                    const ground = kind == .shock;
                    const separation = here.planar(p.pos);
                    const inside = if (ground) @abs(separation - shot.age * shot.vel.x) < 26 else separation < 48;
                    if (inside and p.pos.y > here.y - 19 and p.pos.y - 127 < here.y + 18) {
                        const result = p.hit(self, shot.power, if (ground) p.pos.sub(here).flat().unit() else shot.vel.unit(), if (ground) .magic else .ranged);
                        if (result == .parried) {
                            const dir = b.body.hip.sub(here).unit();
                            self.spawn(.reflected, here, dir.mul(1100), 2, 1);
                        }
                        if (result == .wounded) self.wound = if (ground) .ascend else .choir;
                        shot.limit = 0;
                    }
                },
            }
            if (done or here.flat().length() > m.radius + 450) shot.limit = 0;
            if (self.outcome != .fighting) return;
        }
    }
    pub fn fabric(self: *World) void {
        const p = &self.player;
        const roll = if (!p.mage and p.action == .roll) cloth.Roll.init(&p.body, p.roll_dir) else null;
        self.cloak.step(&p.body, self.time, 0, roll, null);
        const b = &self.boss;
        self.mantle.step(&b.body, b.time, b.blaze, null, cloth.Guard.pose(&p.body, roll));
        self.vestments.step(&b.body, b.time, b.blaze);
        self.fans.step(b, self.player.pos);
        const anchor = b.body.neck;
        for (&self.chain, 0..) |*c, i| {
            const k = m.num(i);
            const chest = b.body.chest;
            c.step(anchor.local(chest, 43 - k * 42, 9 + 8 * k, 40), 6 + 2.1 * k, self.time + k, chest.mul(0.18 * b.recoil), chest);
        }
    }
    pub fn finish(self: *World, result: Outcome) void {
        if (self.outcome != .fighting) return;
        self.outcome = result;
        self.shots = @splat(.{});
        self.emit(if (result == .victory) .win else .lose, if (result == .victory) self.boss.body.neck else self.player.body.hip, 1);
        self.frozen = 0.105;
    }
    pub fn step(self: *World, buttons: u32, lateral: f32, forward: f32) void {
        self.pending |= buttons & ~self.input;
        self.input = buttons;
        self.fx.step();
        if (self.frozen > 0) {
            self.frozen -= m.dt;
            return;
        }
        if (self.outcome != .fighting) {
            self.ended += m.dt;
            if (self.outcome == .victory) {
                const b = &self.boss;
                b.fall = m.ease(self.ended / 1.3);
                b.pose();
                if (self.ended < 1.4) self.fx.spray(b.body.neck.add(v(self.fx.random.signed() * 94, self.fx.random.signed() * 84, self.fx.random.signed() * 70)), 0, 4, 240);
            } else {
                self.player.fall = m.ease(self.ended / 0.77);
                self.player.pose(self);
            }
            self.fabric();
            return;
        }
        self.time += m.dt;
        const x = m.num(buttons >> 1 & 1) - m.num(buttons & 1);
        const z = m.num(buttons >> 8 & 1) - m.num(buttons >> 9 & 1);
        self.player.act(self, buttons, self.pending, v(x + lateral, 0, z + forward).limited(1));
        self.pending = 0;
        if (self.outcome == .fighting) self.boss.act(self);
        if (self.outcome == .fighting) self.moveShots();
        const p = &self.player;
        const b = &self.boss;
        if (p.feet.landed and p.gait.length() > 70 and p.action != .roll) {
            self.emit(.step, if (p.feet.moving_right) p.body.right_foot else p.body.left_foot, 0.43);
        }
        if (b.feet.landed and b.vel.length() > 36) {
            self.emit(.step, if (b.feet.moving_right) b.body.right_foot else b.body.left_foot, 1);
        }
        self.fabric();
    }
};
