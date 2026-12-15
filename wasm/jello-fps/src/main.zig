// Zig 0.15.2 / wasm32-freestanding. All storage has a fixed lifetime. The JS
// bridge creates its typed views once, even across restarts and theme changes.
const m = @import("math.zig");
const soft = @import("soft.zig");
const mesh = @import("mesh.zig");
const fx = @import("effects.zig");
const game = @import("game.zig");
const gallery = @import("gallery.zig");
const arcade = @import("arcade.zig");
const boards = @import("boards.zig");
const flight = @import("flight.zig");
const Player = @import("arena.zig").Player;

var pool: [game.capacity]game.Target = undefined;
var world: game.Game = .{ .targets = &pool };
// Two bounded checkpoints hold the last launch and the finished board.
// Playback can be abandoned at any frame without changing the saved result.
// The game pointer still refers to the single live pool after a restore.
const Moment = struct {
    sim: game.Game,
    bodies: @TypeOf(pool),
    spray: fx.Snapshot,

    fn capture(self: *Moment) void {
        self.sim = world;
        self.bodies = pool;
        self.spray = fx.Snapshot.capture();
    }

    fn restore(self: *const Moment) void {
        world = self.sim;
        pool = self.bodies;
        self.spray.apply();
        publish();
    }
};
var before: Moment = undefined;
var after: Moment = undefined;
const View = enum { player, preview, replay };
var view: View = .player;

// Worst case includes all 16 trails, 12 sets of shadows, shockwaves, the
// sight line, and six portal hoops. The pool still fits the 2 MiB memory.
const extra = 5632;
var vertices: [game.capacity * mesh.vertex_count + fx.capacity * 12 + extra]mesh.Vertex = undefined;
var indices: [game.capacity * mesh.faces.len * 3 + fx.capacity * 60 + extra * 3 / 2]u16 = undefined;
var stream = mesh.Stream{ .vertices = &vertices, .indices = &indices };

const State = extern struct {
    eye: m.Vec,
    yaw: f32,
    pitch: f32,
    time: f32,
    phase: f32,
    score: f32,
    board: f32,
    par: f32,
    remaining: f32,
    chain: f32,
    best_chain: f32,
    focusing: f32,
    guiding: f32,
    kick: f32,
    impact: f32,
    alert: f32,
    event: f32,
    points: f32,
    shots: f32,
    pops: f32,
    banks: f32,
    splits: f32,
    near: f32,
    flight: f32,
    stride: f32,
    movement: f32,
    nodes: f32,
    constraints: f32,
    vertices: f32,
    shadows_end: f32,
    solids_end: f32,
    end: f32,
    ball: m.Vec,
    wave: m.Vec,
    ripple: f32,
    ring_size: f32,
    finish: f32,
    reward: f32,
    seed: f32,
    boosted: f32,
};
const Info = extern struct { center: m.Vec = .{}, radius: f32 = 0, kind: f32 = 0, fuse: f32 = 0, speed: m.Vec = .{}, linked: f32 = -1 };
var state: State = undefined;
var targets: [game.capacity]Info = undefined;

fn publish() void {
    const p = &world.player;
    var live: usize = 0;
    for (world.targets, &targets) |*t, *info| {
        if (!t.active) {
            info.* = .{};
            continue;
        }
        live += 1;
        info.* = .{ .center = t.body.center, .radius = t.body.radius, .kind = m.num(@intFromEnum(t.pin.kind)), .fuse = t.fuse, .speed = t.body.speed, .linked = if (t.pin.linked) |j| m.num(j) else -1 };
    }
    const current = world.current();
    state = .{
        .eye = p.eye,
        .yaw = p.yaw,
        .pitch = p.pitch,
        .time = world.time,
        .phase = m.num(@intFromEnum(world.phase)),
        .score = m.num(world.score),
        .board = m.num(@intFromEnum(world.layout.id)),
        .par = m.num(world.layout.par),
        .remaining = m.num(live),
        .chain = m.num(world.chain),
        .best_chain = m.num(world.best_chain),
        .focusing = m.num(@intFromBool(world.focusing)),
        .guiding = m.num(@intFromBool(world.guiding)),
        .kick = world.kick,
        .impact = world.impact,
        .alert = world.alert,
        .event = m.num(world.event),
        .points = m.num(world.last_points),
        .shots = m.num(world.shots),
        .pops = m.num(world.pops),
        .banks = m.num(world.banks),
        .splits = m.num(world.splits),
        .near = m.num(world.nearSplit()),
        .flight = if (current) |b| b.life / flight.lifetime else 0,
        .stride = p.stride,
        .movement = @min(1, @sqrt(p.velocity.length2()) / 7.8),
        .nodes = m.num(live * soft.count),
        .constraints = m.num(live * soft.constraints),
        .vertices = 0,
        .shadows_end = 0,
        .solids_end = 0,
        .end = 0,
        .ball = if (current) |b| b.pos else .{},
        .wave = world.wave,
        .ripple = world.ripple,
        .ring_size = world.ring_size,
        .finish = world.finish,
        .reward = m.num(world.reward),
        .seed = m.num(world.layout.seed),
        .boosted = m.num(@intFromBool(if (current) |b| b.boosted else p.boosted())),
    };
}

export fn init() usize {
    soft.init();
    mesh.init();
    gallery.build();
    reset(true, 0, 1);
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

export fn reset(menu: bool, board: u32, seed: u32) void {
    view = .player;
    world.reset(menu, @enumFromInt(@min(board, @intFromEnum(boards.Board.remix))), seed & 0xffffff);
    publish();
}

export fn step(dt: f32, strafe: f32, ahead: f32, yaw: f32, pitch: f32, buttons: u32) void {
    if (view == .player and world.phase == .playing and world.pressedSinceLastFrame(buttons) & 1 != 0) before.capture();
    world.step(dt, strafe, ahead, yaw, pitch, buttons);
    publish();
}

export fn poke(x: f32, y: f32) bool {
    return world.poke(x, y);
}

// Preview and playback are mutually exclusive. Reuse the return checkpoint
// so browsing from a paused board never advances or rerolls it.
export fn preview(board: u32, seed: u32) void {
    if (view == .replay) return;
    if (view == .player) after.capture();
    view = .preview;
    world.reset(false, @enumFromInt(@min(board, @intFromEnum(boards.Board.remix))), seed & 0xffffff);
    publish();
}
export fn rewind() bool {
    if (view == .preview) return false;
    if (view == .player) {
        if (world.phase != .clear or world.shots == 0) return false;
        after.capture();
        view = .replay;
    }
    before.restore();
    return true;
}
export fn endView() void {
    if (view == .player) return;
    view = .player;
    after.restore();
}
export fn observe(x: f32, y: f32, z: f32, yaw: f32, pitch: f32) void {
    if (view == .player) return;
    const camera = Player{ .eye = m.v(x, y, z), .yaw = yaw, .pitch = pitch };
    state.eye = camera.eye;
    state.yaw = yaw;
    state.pitch = pitch;
    prepare(&camera);
}
export fn pack() void {
    prepare(&world.player);
}
fn prepare(camera: *const Player) void {
    stream.reset();
    for (world.targets) |*t| if (t.active) {
        fx.shadow(&stream, t.body.center, t.body.radius, m.num(@intFromEnum(t.pin.kind)));
    };
    state.shadows_end = m.num(stream.end);
    world.solids(&stream);
    arcade.solids(&world, &stream, camera.eye);
    state.solids_end = m.num(stream.end);
    fx.packLight(&stream);
    arcade.lights(&world, &stream, camera, view != .player);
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
    if (i >= targets.len or !world.targets[i].active) return;
    world.targets[i].body.punch(m.v(x, y, z), m.v(dx, dy, dz));
}
