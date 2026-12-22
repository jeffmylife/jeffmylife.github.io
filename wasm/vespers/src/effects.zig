const m = @import("math.zig");
const v = m.v;
const Vec = m.Vec;

// Event indices are part of the audio/visual ABI in bindings.ts.
pub const Cue = enum {
    step,
    draw,
    swing,
    stab,
    cast,
    rime,
    storm,
    strike,
    flesh,
    parry,
    brace,
    dodge,
    land,
    jump,
    drink,
    heal,
    tell,
    rush,
    slam,
    wave,
    spear,
    toll,
    stagger,
    change,
    win,
    lose,
    empty,
    focus,
    scrape,
    shatter,
    perfect,
    guard_break,
};
pub const Event = extern struct { kind: f32, pos: Vec, amount: f32 };
pub const Particle = extern struct {
    pos: Vec = .{},
    vel: Vec = .{},
    life: f32 = 0,
    max_life: f32 = 0,
    color: f32 = 0,
    size: f32 = 0,
};
pub const Effects = struct {
    random: m.Random = .{ .seed = 28331 },
    queue: [48]Event = undefined,
    count: usize = 0,
    sparks: [768]Particle = @splat(.{}),
    cursor: usize = 0,

    pub fn emit(self: *Effects, kind: Cue, pos: Vec, amount: f32) void {
        if (self.count < self.queue.len) {
            self.queue[self.count] = .{ .kind = m.tag(kind), .pos = pos, .amount = amount };
            self.count += 1;
        }
        switch (kind) {
            .strike => self.spray(pos, if (amount < 0) 1 else 0, 38, 520),
            .flesh => self.spray(pos, 2, 28, 360),
            .parry, .perfect, .focus => self.spray(pos, 3, 52, 450),
            .brace, .scrape, .guard_break => self.spray(pos, 0, 25, 390),
            .shatter, .rime => self.spray(pos, 1, 52, 375),
            .jump, .step, .dodge, .land => self.spray(pos, 4, 16, 175),
            .cast => self.spray(pos, 0, 20, 265),
            .storm => self.spray(pos, 5, 85, 675),
            .heal => self.spray(pos, 3, 65, 254),
            .slam, .spear => {
                self.spray(pos, 0, 72, 540);
                self.spray(pos, 4, 24, 340);
                self.spray(pos, 6, if (kind == .slam) 38 else 17, 489);
            },
            .toll => self.spray(pos, 2, 44, 320),
            .change, .win => {
                self.spray(pos, 0, 180, 730);
                self.spray(pos, 3, 180, 490);
            },
            .stagger => self.spray(pos, 3, 88, 475),
            else => {},
        }
    }

    pub fn spray(self: *Effects, pos: Vec, color: u8, count: usize, speed: f32) void {
        const r = &self.random;
        for (0..count) |_| {
            const theta = r.next() * (if (pos.y > -36) m.pi else 2 * m.pi);
            const life = 0.18 + r.next() * 0.64;
            self.sparks[self.cursor] = .{
                .pos = pos,
                .vel = v(@cos(theta), -@sin(theta), r.signed()).unit().mul(speed * (0.14 + 0.86 * r.next())),
                .max_life = life,
                .life = life,
                .size = 0.75 + 2.1 * r.next(),
                .color = m.num(color),
            };
            self.cursor = (self.cursor + 1) % self.sparks.len;
        }
    }
    pub fn step(self: *Effects) void {
        for (&self.sparks) |*s| {
            if (s.life <= 0) continue;
            s.life -= m.dt;
            s.pos = s.pos.add(s.vel.mul(m.dt));
            s.vel.y += (if (s.color == 4 or s.color == 2 or s.color == 6) @as(f32, 910) else 340) * m.dt;
            s.vel = s.vel.mul(0.988);
            if (s.pos.y >= 0) {
                s.pos.y = -0.1;
                s.vel.y *= -0.4;
                s.vel.x *= 0.6;
                s.vel.z *= 0.6;
                s.life *= 0.79;
            }
        }
    }
};
