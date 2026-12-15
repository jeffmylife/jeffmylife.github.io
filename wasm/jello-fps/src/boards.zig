// A board sets the rest positions and the forces pulling the gels toward
// them. The PBD solver always owns the actual surface and its momentum.
const m = @import("math.zig");
const Vec = m.Vec;
const v = m.v;
const n = m.num;
const tau = 2 * 3.14159265;

pub const capacity = 12;
pub const Board = enum(u8) { domino, wheel, wires, tunnel, serpent, pinball, bloom, eclipse, remix };
pub const Kind = enum(u8) { gold, cherry, jade, grape };

pub const Pin = struct {
    home: Vec,
    kind: Kind,
    size: f32,
    linked: ?u8 = null,
    blooms: bool = false,
};

pub const Layout = struct {
    id: Board,
    pins: [capacity]Pin = undefined,
    count: u8 = 0,
    pitch: f32 = 0.104,
    par: u8 = 1,
    seed: u32,

    fn add(self: *Layout, kind: Kind, size: f32, p: Vec) void {
        self.pins[self.count] = .{ .kind = kind, .size = size, .home = p };
        self.count += 1;
    }

    pub fn create(board: Board, seed: u32) Layout {
        var b: Layout = .{ .id = board, .seed = seed };
        switch (board) {
            .domino => {
                // A first shot through the middle lights the two branches.
                b.add(.gold, 1.19, v(0, 2.75, -1));
                for ([_]f32{ -1, 1 }) |s| {
                    b.add(.gold, 0.92, v(s * 2.94, 3.22, -2.85));
                    b.add(.cherry, 1.01, v(s * 5.68, 2.06, -3.48));
                    b.add(.grape, 1.0, v(s * 4.84, 5.17, -4.2));
                    b.add(.jade, 0.81, v(s * 1.58, 5.76, -3.81));
                }
            },
            .wheel => {
                b.par = 2;
                b.pitch = 0.189;
                for (0..8) |i| b.add(if (i % 2 == 0) .jade else .grape, 0.98, wheel(n(i), 0));
            },
            .wires => {
                b.par = 3;
                b.pitch = 0.172;
                for (0..5) |i| {
                    const f = n(i);
                    const kind = ([_]Kind{ .jade, .grape, .cherry, .grape, .jade })[i];
                    const high = if (i % 2 == 0) @as(f32, 1) else -1;
                    b.add(kind, 0.98, v(-5.94 + f * 2.79, 4.4 + high * 1.83, -1.53 - f * 0.81));
                    b.add(kind, 0.92, v(5.94 - f * 2.79, 4.4 - high * 1.83, -8.5 - f * 0.67));
                    b.pins[i * 2].linked = @intCast(i * 2 + 1);
                    b.pins[i * 2 + 1].linked = @intCast(i * 2);
                }
            },
            .tunnel => {
                b.pitch = 0.117;
                b.par = 2;
                for (0..5) |i| {
                    b.add(.cherry, 0.97, v(-6.4 + n(i) * 3.2, 3.46, -7.65));
                    b.add(.jade, 0.86, v(-6.4 + n(i) * 3.2, 5.84, -7.65));
                }
            },
            .serpent => {
                b.par = 3;
                b.pitch = 0.171;
                for (0..12) |i| {
                    const kind: Kind = if (i == 0 or i == 7) .gold else if (i % 3 == 0) .grape else .jade;
                    b.add(kind, if (i == 0) 1.24 else 0.93 - 0.024 * n(i), serpent(n(i), 0));
                }
            },
            .pinball => {
                b.pitch = 0.08;
                b.par = 3;
                for ([_]f32{ -1, 1 }) |s| {
                    b.add(.grape, 1.04, v(6.95 * s, 3.44, -2.2));
                    b.add(.jade, 0.9, v(6.23 * s, 6.54, -5.7));
                    b.add(.cherry, 1.1, v(4.52 * s, 3.65, -9.22));
                    b.add(.jade, 0.92, v(1.75 * s, 1.81, -10.24));
                    b.add(.grape, 0.92, v(1.56 * s, 6.5, -9.1));
                }
            },
            .bloom => {
                b.par = 4;
                b.pitch = 0.172;
                b.add(.cherry, 1.78, v(-3.48, 3.6, -2));
                b.add(.grape, 1.63, v(3.55, 3.6, -2));
                b.add(.jade, 1.57, v(0, 5.55, -8.6));
                for (b.pins[0..b.count]) |*pin| pin.blooms = true;
            },
            .eclipse => {
                b.pitch = 0.234;
                b.par = 3;
                for (0..12) |i| {
                    b.add(if (i % 6 == 1) .gold else if (i < 6) .cherry else .grape, if (i < 6) 1.02 else 0.94, orbit(n(i), 0));
                }
            },
            .remix => {
                b.pitch = 0.167;
                b.par = 4;
                var rng = m.Rng{ .seed = if (seed == 0) 1 else seed };
                // Stratification prevents impossible overlapping starts.
                for (0..12) |i| {
                    const x = (n(i % 4) - 1.5) * 3.92 + rng.signed() * 0.9;
                    const y = 2.27 + n(i / 4) * 2.4 + rng.signed() * 0.55;
                    const z = -5.73 + rng.signed() * 5.1;
                    const kind: Kind = if (i % 5 == seed % 5) .gold else @enumFromInt(1 + @as(u8, @intFromFloat(3 * rng.random())));
                    b.add(kind, 0.76 + rng.random() * 0.37, v(x, y, z));
                }
                const a: u8 = @intCast(seed % 4);
                b.pins[a].linked = 11 - a;
                b.pins[11 - a].linked = a;
            },
        }
        return b;
    }

    pub fn destination(self: *const Layout, index: usize, anchor: Vec, time: f32) Vec {
        const i = n(index);
        switch (self.id) {
            .wheel => return wheel(i, time),
            .serpent => return serpent(i, time),
            .eclipse => return orbit(i, time),
            .remix => return anchor.add(v(0.59 * @sin(i + time), 0.54 * @sin(i + 1.23 * time), 0.64 * @cos(i + time))),
            .wires => return anchor.add(v(0.28 * @sin(i + time), 0.56 * @sin(time * 0.88 + i * 0.54), 0)),
            else => return anchor.add(v(0.081 * @sin(i + time), 0.13 * @sin(1.54 * time + i), 0.08 * @cos(i + time))),
        }
    }
};

pub const hub = v(0, 4.43, -5.15);
fn wheel(i: f32, time: f32) Vec {
    const theta = i * tau / 8 + time * 0.49;
    return hub.add(v(3.62 * @cos(theta), 3.32 * @sin(theta), 0.34 * @cos(time * 1.1 + theta * 2)));
}
fn serpent(i: f32, time: f32) Vec {
    const phase = time * 0.69 - i * 0.425;
    return v(6.68 * @sin(phase), 4.28 + 1.92 * @sin(phase * 2.0 + time * 0.62), -4.65 + 4.84 * @cos(phase));
}
fn orbit(i: f32, time: f32) Vec {
    const inner = i < 6;
    const r: f32 = if (inner) 3.36 else 5.85;
    const theta = i * tau / 6.0 + time * @as(f32, if (inner) 0.84 else -0.51);
    return hub.add(v(r * @cos(theta), r * @sin(theta), 0).rotate(0, if (inner) 0.32 else -0.99));
}

pub const entrance = v(-3.55, 3.16, -0.88);
pub const exit = v(-8.32, 3.88, -7.65);
pub const portal_radius = 2.32;
pub const bumpers = [_]Vec{ v(0, 2.65, -1.6), v(-3.71, 4.93, -5.62), v(3.71, 4.93, -5.62) };
pub const bumper_radius = 1.24;
