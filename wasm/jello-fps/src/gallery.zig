// Static geometry. The gallery and first-person instrument share one upload.
// Dimensions match the playable envelope in arena.zig.
const m = @import("math.zig");
const arena = @import("arena.zig");
const mesh = @import("mesh.zig");
const v = m.v;
const Vec = m.Vec;
const num = m.num;

pub const Mat = enum(u8) {
    floor = 10,
    concrete,
    alloy,
    slate,
    metal,
    black,
    copper,
    jade,
    brass,
    lamp,
    amber,
    mint,
    sky,
    intake,
    curtain,
    enamel,
    steel,
    lens,
    tower,
    beacon,
    intake_sign = 30,
    gate_sign,
    number_one,
    number_two,
    number_three,
    emblem,
    instrument_sign,
    gauge,
    floor_sign,
    side_sign,
    stack_sign,
    burst_sign,
    grid_sign,
    district_sign,
    hazard,
};
var verts: [24576]mesh.Vertex = undefined;
var indices: [verts.len / 4 * 6]u16 = undefined;
pub var stream = mesh.Stream{ .vertices = &verts, .indices = &indices };
pub var deck_vertices: u16 = 0;
pub var room_end: usize = 0;

fn id(mat: Mat) f32 {
    return num(@intFromEnum(mat));
}
pub fn panel(a: Vec, b: Vec, c: Vec, d: Vec, mat: Mat, shade: f32) void {
    stream.quad(a, b, c, d, id(mat), shade);
}

pub fn box(center: Vec, dims: Vec, mat: Mat) void {
    const lo = center.sub(dims.mul(0.5));
    const hi = center.add(dims.mul(0.5));
    const a = v(lo.x, lo.y, hi.z);
    const b = v(hi.x, lo.y, hi.z);
    const c = v(hi.x, hi.y, hi.z);
    const d = v(lo.x, hi.y, hi.z);
    const e = v(lo.x, lo.y, lo.z);
    const f = v(hi.x, lo.y, lo.z);
    const g = v(hi.x, hi.y, lo.z);
    const h = v(lo.x, hi.y, lo.z);
    panel(a, b, c, d, mat, 1);
    panel(f, e, h, g, mat, 1);
    panel(e, a, d, h, mat, 1);
    panel(b, f, g, c, mat, 1);
    panel(d, c, g, h, mat, 1);
    panel(e, f, b, a, mat, 0.86);
}

// Broad faces look toward the player. Passing a negative width reverses
// the sign for the opposite end of the deck.
pub fn sign(x: f32, y: f32, z: f32, w: f32, h: f32, mat: Mat) void {
    panel(v(x - w, y - h, z), v(x + w, y - h, z), v(x + w, y + h, z), v(x - w, y + h, z), mat, 1);
}

pub fn span(a: Vec, b: Vec, r: f32, mat: Mat) void {
    // Two crossed strips keep the thin cables legible from steep angles.
    const up = v(0, r, 0);
    const out = b.sub(a).cross(up).unit().mul(r);
    panel(a.sub(up), b.sub(up), b.add(up), a.add(up), mat, 1);
    panel(a.sub(out), b.sub(out), b.add(out), a.add(out), mat, 1);
}

fn checkpoint(exit: bool) void {
    const z: f32 = if (exit) arena.back else arena.intake;
    const d: f32 = if (exit) -1 else 1;
    const light: Mat = if (exit) .mint else .amber;
    const front = z + d * 0.23;
    // Recessed transfer bay and its armored lintel.
    sign(0, 2.33, z, 4.4 * d, 2.34, if (exit) .curtain else .intake);
    box(v(0, 5.21, z - d * 0.61), v(10.4, 1.21, 1.66), .metal);
    box(v(0, 5.8, z - d * 0.76), v(11, 0.19, 2.12), .black);
    box(v(0, 4.65, front), v(8.55, 0.075, 0.11), light);
    sign(0, 5.22, front, (if (exit) @as(f32, 2.65) else 1.84) * d, 0.49, if (exit) .gate_sign else .intake_sign);
    for ([_]f32{ -1, 1 }) |s| {
        const x = 4.79 * s;
        box(v(x, 3.18, z - d * 0.28), v(1.12, 6.36, 1.49), .slate);
        box(v(x, 3.14, z + d * 0.48), v(0.91, 5.97, 0.14), .black);
        box(v(x, 3.24, z + d * 0.57), v(0.32, 5.6, 0.06), .alloy);
        box(v(4.235 * s, 2.33, z + d * 0.5), v(0.089, 4.66, 0.08), light);
        box(v(5.23 * s, 5.77, z + d * 0.48), v(0.14, 0.74, 0.12), .lamp);
        box(v(x, 6.53, z - d * 0.4), v(0.18, 0.42, 0.18), .beacon);
        for (0..4) |i| {
            const y = 1.05 + num(i) * 1.16;
            box(v(x, y, z + d * 0.61), v(1.03, 0.17, 0.13), .metal);
            box(v(x, y + 0.08, z + d * 0.69), v(0.51, 0.045, 0.018), light);
        }
        // Staggered cooling banks leave space for the city above them.
        box(v(7.75 * s, 1.99, z - 0.54 * d), v(4.93, 4.02, 1.42), .concrete);
        box(v(7.75 * s, 4.04, z - 0.54 * d), v(5, 0.19, 1.7), .steel);
        box(v(8.06 * s, 1.95, front), v(2.8, 3.14, 0.16), .metal);
        sign(8.06 * s, 1.92, front + 0.091 * d, 1.24 * d, 1.18, if (s * d < 0) .number_one else .emblem);
        for (0..11) |i| {
            box(v(5.99 * s, 0.48 + num(i) * 0.29, front), v(0.97, 0.12, 0.41), .black);
        }
        box(v(7.75 * s, 0.26, z + d * 0.29), v(4.62, 0.17, 0.14), light);
        sign(7.71 * s, 3.78, front, 2.3 * d, 0.11, .hazard);
    }
}

fn side(s: f32) void {
    const x = s * arena.width;
    box(v(x + s * 0.28, 0.54, -1.5), v(0.56, 1.09, 27), .black);
    box(v(x + s * 0.21, 1.146, -1.5), v(0.6, 0.13, 27), .steel);
    box(v(x + s * 0.19, 1.55, -1.5), v(0.092, 0.086, 27), .metal);
    for (0..6) |i| {
        const z = -12.75 + 4.5 * num(i);
        const a = x - 0.16 * s;
        const tint: Mat = if (i == 0) .amber else .mint;
        box(v(x, 0.52, z), v(0.21, 0.84, 4.21), .slate);
        box(v(a, 0.33, z), v(0.04, 0.082, 3.31), tint);
        box(v(x + 0.19 * s, 1.11, z - 2.2), v(0.24, 1.14, 0.15), .metal);
        for (0..3) |j| {
            box(v(a, 0.71, z + 1.61 - num(j) * 0.17), v(0.04, 0.28, 0.086), .copper);
        }
        if (i % 2 == 0) {
            box(v(x + 0.75 * s, 1.5, z), v(1.4, 3.06, 2.5), .metal);
            box(v(x + 0.67 * s, 3.06, z), v(1.61, 0.16, 2.72), .slate);
            box(v(a, 2.92, z), v(0.05, 0.045, 1.95), .lamp);
            const mat: Mat = switch (i) {
                0 => .number_one,
                2 => .number_two,
                else => .number_three,
            };
            panel(v(x, 1.39, z - 0.93 * s), v(x, 1.39, z + 0.93 * s), v(x, 2.8, z + 0.93 * s), v(x, 2.8, z - 0.93 * s), mat, 1);
        }
    }
}

fn gate() void {
    for ([_]f32{ -1, 1 }) |s| {
        box(v(9.93 * s, 3.92, arena.gate), v(0.32, 7.84, 0.64), .black);
        box(v(9.75 * s, 3.44, arena.gate), v(0.08, 6.88, 0.16), .mint);
        span(v(9.94 * s, 5.62, arena.gate), v(7.69 * s, 7.55, arena.gate), 0.18, .steel);
    }
    box(v(0, 7.63, arena.gate), v(20, 0.49, 0.72), .metal);
    box(v(0, 7.35, arena.gate), v(20, 0.06, 0.16), .mint);
    sign(0, 7.64, arena.gate - 0.38, -1.48, 0.28, .gate_sign);
}

pub fn build() void {
    stream.reset();
    const w = arena.width;
    panel(v(-w, 0, arena.back), v(w, 0, arena.back), v(w, 0, arena.intake), v(-w, 0, arena.intake), .floor, 1);
    checkpoint(false);
    checkpoint(true);
    side(-1);
    side(1);
    gate();
    deck_vertices = stream.n;
    @import("city.zig").build();
    room_end = stream.end;
    @import("instrument.zig").build();
}
