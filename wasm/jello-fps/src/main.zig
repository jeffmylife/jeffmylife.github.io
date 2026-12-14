// Zig 0.15.2 / wasm32-freestanding. All storage has a fixed lifetime. The JS
// bridge creates its typed views once, even across restarts and theme changes.
const m = @import("math.zig");
const soft = @import("soft.zig");
const mesh = @import("mesh.zig");
const fx = @import("effects.zig");
const game = @import("game.zig");
const gallery = @import("gallery.zig");
const storm = @import("storm.zig");

var pool: [game.capacity]game.Target = undefined;
var world: game.Game = .{ .targets = &pool };
// Shadow quads, two shatter rings, one strike with eight filaments, the
// Crown's segmented hoops and tracer all fit inside the extra 2,048 vertices.
const dynamic_capacity = game.capacity * mesh.vertex_count + fx.capacity * 12 + 2048;
var vertices: [dynamic_capacity]mesh.Vertex = undefined;
var indices: [game.capacity * mesh.faces.len * 3 + fx.capacity * 60 + 3072]u16 = undefined;
var stream = mesh.Stream{ .vertices = &vertices, .indices = &indices };

// Shared ABI. Keep this layout in sync with abi.mjs. Floats avoid type
// punning in the hot path. Positions and counters are updated even without
// a mesh pack, so simulation tests need no graphics context.
const State = extern struct {
    eye: m.Vec,
    yaw: f32,
    pitch: f32,
    time: f32,
    phase: f32,
    score: f32,
    wave: f32,
    integrity: f32,
    remaining: f32,
    streak: f32,
    focus: f32,
    focusing: f32,
    seal: f32,
    kick: f32,
    hit: f32,
    damage: f32,
    event: f32,
    alert: f32,
    points: f32,
    kills: f32,
    intermission: f32,
    stride: f32,
    movement: f32,
    nodes: f32,
    constraints: f32,
    vertices: f32,
    shadows_end: f32,
    solids_end: f32,
    end: f32,
    exhausted: f32,
    critical: f32,
    cores: f32,
    shots: f32,
    hits: f32,
    dodges: f32,
    evade_time: f32,
    last_damage: f32,
    hazard: f32,
    danger: f32,
    mark_x: f32,
    mark_z: f32,
    clock: f32,
    duration: f32,
    radius: f32,
    arrival: f32,
    crown: f32,
    deflected: f32,
};
var state: State = undefined;
const Info = extern struct { center: m.Vec, radius: f32, hp: f32, seal: f32, color: f32, speed: m.Vec, core: m.Vec = .{} };
var targets: [game.capacity]Info = undefined;

fn publish() void {
    const player = &world.player;
    const arrival = world.arrival();
    const danger = if (world.storm.phase == .sweep)
        arrival >= 0 and player.feetAfter(arrival) < storm.clearance
    else
        world.storm.unsafe(player.eye);
    var live: usize = 0;
    var active: usize = 0;
    var crown: f32 = 0;
    for (world.targets, &targets) |*t, *info| {
        if (!t.active) {
            info.* = .{ .center = .{}, .radius = 0, .hp = 0, .seal = 0, .color = 0, .speed = .{} };
            continue;
        }
        active += 1;
        if (t.color == 0) crown = m.num(t.hp) / game.crown_hp;
        if (t.seal == 0) live += 1;
        info.* = .{ .center = t.body.center, .radius = t.body.radius, .hp = m.num(t.hp), .seal = t.seal, .color = m.num(t.color), .speed = t.body.speed, .core = t.core() };
    }
    state = .{
        .eye = player.eye,
        .yaw = player.yaw,
        .pitch = player.pitch,
        .time = world.time,
        .phase = m.num(@intFromEnum(world.phase)),
        .score = m.num(world.score),
        .wave = m.num(world.wave),
        .integrity = m.num(world.integrity),
        .remaining = m.num(active + world.remaining),
        .streak = m.num(world.streak),
        .focus = world.focus,
        .focusing = @floatFromInt(@intFromBool(world.focusing)),
        .seal = 1 - world.seal_timer / game.seal_cooldown,
        .kick = world.kick,
        .hit = world.aim_hit,
        .damage = world.damage,
        .event = m.num(world.event),
        .alert = world.alert,
        .points = m.num(world.last_points),
        .kills = m.num(world.kills),
        .intermission = world.intermission,
        .stride = player.stride,
        .movement = @min(1, @sqrt(player.velocity.length2()) / 7.8),
        .nodes = m.num(live * soft.count),
        .constraints = m.num(live * soft.constraints),
        .vertices = 0,
        .shadows_end = 0,
        .solids_end = 0,
        .end = 0,
        .exhausted = @floatFromInt(@intFromBool(world.exhausted)),
        .critical = world.critical,
        .cores = m.num(world.cores),
        .shots = m.num(world.shots),
        .hits = m.num(world.hits),
        .dodges = m.num(world.dodges),
        .evade_time = world.evade_time,
        .last_damage = m.num(world.last_damage),
        .hazard = m.num(@intFromEnum(world.storm.phase)),
        .danger = @floatFromInt(@intFromBool(danger)),
        .mark_x = world.storm.point.x,
        .mark_z = world.storm.point.z,
        .clock = world.storm.clock,
        .duration = world.storm.duration,
        .radius = storm.radius,
        .arrival = arrival,
        .crown = crown,
        .deflected = world.deflected,
    };
}

export fn init() usize {
    soft.init();
    mesh.init();
    gallery.build();
    reset(true);
    return @intFromPtr(&state);
}

export fn staticVertexPtr() usize {
    return @intFromPtr(gallery.stream.vertices.ptr);
}
export fn staticIndexPtr() usize {
    return @intFromPtr(gallery.stream.indices.ptr);
}
export fn staticVertices() usize {
    return gallery.stream.n;
}
export fn staticIndices() usize {
    return gallery.stream.end;
}
export fn roomEnd() usize {
    return gallery.room_end;
}

export fn reset(menu: bool) void {
    world.reset(menu);
    publish();
}

export fn step(dt: f32, strafe: f32, ahead: f32, yaw: f32, pitch: f32, buttons: u32) void {
    world.step(dt, strafe, ahead, yaw, pitch, buttons);
    publish();
}

export fn poke(x: f32, y: f32) bool {
    return world.poke(x, y);
}

export fn pack() void {
    stream.reset();
    for (world.targets) |*t| {
        if (t.active) fx.shadow(&stream, t.body.center, t.body.radius, if (t.seal > 0) 4 else m.num(t.color));
    }
    state.shadows_end = m.num(stream.end);
    world.pack(&stream);
    state.solids_end = m.num(stream.end);
    if (world.phase != .gallery) {
        fx.packLight(&stream, &world.player);
        storm.pack(&world.storm, &stream, &world.player, world.time);
        for (world.targets) |*t| {
            if (t.active and t.color == 0) storm.crown(&stream, t.body.center, t.body.radius, world.time, state.crown);
        }
    }
    state.end = m.num(stream.end);
    state.vertices = m.num(stream.n);
}

export fn vertexPtr() usize {
    return @intFromPtr(&vertices);
}
export fn indexPtr() usize {
    return @intFromPtr(&indices);
}
export fn vertexCapacity() usize {
    return vertices.len;
}
export fn indexCapacity() usize {
    return indices.len;
}
export fn targetPtr() usize {
    return @intFromPtr(&targets);
}
export fn targetCount() usize {
    return targets.len;
}

// Nodal diagnostics and controlled impulses for reproducible solver tests.
export fn volumeRatio(i: usize) f32 {
    if (i >= targets.len or !world.targets[i].active) return 0;
    return world.targets[i].body.volumeRatio();
}
export fn impulse(i: usize, x: f32, y: f32, z: f32, dx: f32, dy: f32, dz: f32) void {
    if (i >= targets.len or !world.targets[i].active or world.targets[i].seal > 0) return;
    world.targets[i].body.punch(m.v(x, y, z), m.v(dx, dy, dz));
}
