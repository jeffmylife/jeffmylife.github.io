// A fixed 120 Hz combat world. There are no imports, allocators or memory
// growth. The renderer borrows the same views for the lifetime of a match.
const m = @import("math.zig");
const duel = @import("duel.zig");
const saint = @import("saint.zig");
const drapery = @import("drapery.zig");
const fx = @import("effects.zig");
const Skeleton = @import("rig.zig").Skeleton;

var world: duel.World = .{};
const Frame = extern struct {
    time: f32,
    result: f32,
    ended: f32,
    freeze: f32,
    hp: f32,
    mana: f32,
    stamina: f32,
    flasks: f32,
    mage: f32,
    x: f32,
    y: f32,
    z: f32,
    velocity: f32,
    action: f32,
    clock: f32,
    power: f32,
    angle: f32,
    omega: f32,
    impact: f32,
    invulnerable: f32,
    recoil: f32,
    counter: f32,
    rollCD: f32,
    rollX: f32,
    rollZ: f32,
    iceCD: f32,
    stormCD: f32,
    bossHP: f32,
    maxHP: f32,
    bx: f32,
    by: f32,
    bz: f32,
    speed: f32,
    move: f32,
    elapsed: f32,
    wind: f32,
    strike: f32,
    recover: f32,
    active: f32,
    target: f32,
    targetZ: f32,
    phase: f32,
    blaze: f32,
    chill: f32,
    flash: f32,
    poise: f32,
    hits: f32,
    wound: f32,
    deflects: f32,
    evades: f32,
};
var frame: Frame = undefined;
var chains: [3][drapery.links]m.Vec = undefined;

export fn restart(mage: u32, seed: u32) void {
    world.init(mage != 0, seed);
}
export fn tick(input: u32, lateral: f32, forward: f32) void {
    world.step(input, lateral, forward);
}
export fn snapshot() *const Frame {
    const w = &world;
    const b = &w.boss;
    const p = &w.player;
    const timing = saint.timing(b.action);
    frame = .{
        .time = w.time,
        .result = m.tag(w.outcome),
        .ended = w.ended,
        .freeze = w.frozen,
        .hp = p.hp,
        .mana = p.mana,
        .stamina = p.stamina,
        .flasks = m.num(p.flasks),
        .mage = m.num(@intFromBool(p.mage)),
        .x = p.pos.x,
        .y = p.pos.y,
        .z = p.pos.z,
        .velocity = p.gait.length(),
        .action = m.tag(p.action),
        .clock = p.clock,
        .power = p.power,
        .angle = p.angle,
        .omega = p.omega,
        .impact = m.num(@intFromBool(p.impact)),
        .invulnerable = p.invincible,
        .recoil = p.recoil,
        .counter = p.counter,
        .rollCD = p.roll_cd,
        .rollX = p.roll_dir.x,
        .rollZ = p.roll_dir.z,
        .iceCD = p.ice_cd,
        .stormCD = p.storm_cd,
        .bossHP = b.hp,
        .maxHP = saint.health,
        .bx = b.pos.x,
        .by = b.pos.y,
        .bz = b.pos.z,
        .speed = b.vel.length(),
        .move = m.tag(b.action),
        .elapsed = b.clock,
        .wind = timing.wind,
        .strike = timing.strike,
        .recover = timing.recover,
        .active = m.num(@intFromBool(b.active)),
        .target = b.target.x,
        .targetZ = b.target.z,
        .phase = m.num(@intFromBool(b.phase2)) + 1,
        .blaze = b.blaze,
        .chill = b.chill,
        .flash = b.flash,
        .poise = b.fraction(),
        .hits = m.num(w.hits),
        .wound = m.tag(w.wound),
        .deflects = m.num(w.deflects),
        .evades = m.num(w.evades),
    };
    for (&world.chain, &chains) |*source, *dest| dest.* = source.pos;
    return &frame;
}
export fn hero() *const Skeleton {
    return &world.player.body;
}
export fn saintRig() *const Skeleton {
    return &world.boss.body;
}
export fn cloak() [*]const m.Vec {
    return &world.cloak.pos;
}
export fn mantle() [*]const m.Vec {
    return &world.mantle.pos;
}
export fn vestments() [*]const m.Vec {
    return &world.vestments.pos;
}
export fn bells() [*]const [drapery.links]m.Vec {
    return &chains;
}
export fn plumes() [*]const @import("plumes.zig").Quill {
    return &world.fans.quills;
}
export fn shots() [*]const duel.Shot {
    return &world.shots;
}
export fn particles() [*]const fx.Particle {
    return &world.fx.sparks;
}
export fn events() [*]const fx.Event {
    return &world.fx.queue;
}
export fn consume() u32 {
    const n = world.fx.count;
    world.fx.count = 0;
    return @intCast(n);
}
export fn fields() [*:0]const u8 {
    comptime var names: []const u8 = "";
    inline for (@typeInfo(Frame).@"struct".fields) |f| names = names ++ f.name ++ " ";
    return names ++ "\x00";
}

// Let the bells and cloth settle in the wind during the skippable entrance.
// Neither the duel clock nor the enemy's first attack advances here.
export fn entrance() void {
    world.boss.time += m.dt;
    world.boss.pose();
    world.fabric();
}

// A quiet counterpart to entrance() for the walking experience. This is
// internal to Zig so the duel's public Wasm API and simulation stay unchanged.
pub fn vigil(blaze: f32, gaze: f32) void {
    const b = &world.boss;
    world.time += m.dt;
    b.time += m.dt;
    const open = m.clamp(blaze, 0, 1);
    b.blaze = open;
    const turn = m.clamp(gaze, -0.62, 0.62);
    const forward = m.v(0, 0, 1);
    b.face = b.face.lerp(forward.yaw(turn * 0.58), 0.016).unit();
    b.pose();
    // Rest the weapon across the body. Lift the mask as the choir rises.
    const s = &b.body;
    const pitch = 0.693 - open * 0.263 + 0.033 * @sin(b.time * 1.83);
    const dir = b.face.yaw(1.31);
    s.nod += 0.38 - 0.16 * open;
    s.face = b.face.yaw(turn * 0.49);
    s.edge = m.axis(pitch + m.pi * 0.5, dir);
    s.arms(s.neck.local(b.face, 8, 72 + 4 * @sin(b.time * 2), 61), m.axis(pitch, dir), 274, 32, true);
    world.fabric();
}
