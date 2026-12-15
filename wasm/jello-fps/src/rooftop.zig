// The raised banks double as springboards for angled pinball shots.
const arena = @import("arena.zig");
const g = @import("gallery.zig");
const m = @import("math.zig");
const box = g.box;
const v = m.v;

pub fn bank(s: f32) void {
    const a = arena.bank * s;
    const b = arena.ridge * s;
    const c = arena.width * s;
    const h = arena.raised;
    const z0 = arena.intake;
    const z1 = arena.back;
    g.panel(v(a, 0, z1), v(b, h, z1), v(b, h, z0), v(a, 0, z0), .bank, 1);
    g.panel(v(b, h, z1), v(c, h, z1), v(c, h, z0), v(b, h, z0), .bank, 1);
    // An illuminated lip, truncated fence posts and sunken maintenance lights.
    box(v(b, h + 0.012, -1.5), v(0.082, 0.029, 26.92), .steel);
    box(v(c + 0.07 * s, h + 0.47, -1.5), v(0.28, 0.94, 27), .panelled);
    box(v(c - s * 0.085, h + 0.82, -1.5), v(0.095, 0.075, 27), .mint);
    for (0..9) |i| {
        const z = -13.5 + 3 * m.num(i);
        box(v(c, h + 0.54, z), v(0.34, 1.08, 0.25), .enamel);
        box(v(b, h + 0.029, z), v(0.096, 0.023, 1.91), .mint);
    }
    // Cantilevered maintenance lights. The lens coordinates match the
    // origins of the two mist volumes in the rain pass.
    const z = -8.85;
    box(v(10.36 * s, 4.98, z), v(0.68, 6.25, 0.58), .metal);
    box(v(10.01 * s, 5.16, z), v(0.085, 4.8, 0.19), .slate);
    box(v(10.32 * s, 6.35, z + 0.32), v(0.12, 1.98, 0.031), .mint);
    box(v(9.45 * s, 8.01, z), v(2.67, 0.23, 0.52), .enamel);
    g.span(v(10.35 * s, 6.6, z), v(8.9 * s, 7.98, z), 0.12, .steel);
    box(v(8.48 * s, 7.84, z), v(0.24, 0.31, 0.29), .black);
    box(v(8.48 * s, 7.57, z), v(0.95, 0.4, 0.72), .metal);
    box(v(8.48 * s, 7.38, z), v(0.77, 0.095, 0.6), .lamp);
    box(v(10.38 * s, 8.27, z), v(0.21, 0.28, 0.21), .beacon);
}

// A suspended transit line crosses behind the intake. All rail cars are
// translated together in the vertex stage, including the mirror pass.
pub fn transit() void {
    const z = -19.32;
    const y = 7.57;
    box(v(0, y - 0.98, z), v(75, 0.45, 2.24), .rail);
    box(v(0, y - 0.93, z + 1.131), v(75, 0.046, 0.051), .mint);
    for (0..8) |n| {
        const x = m.num(n) * 8 - 28;
        box(v(x, y - 1.23, z), v(0.29, 0.39, 2.72), .steel);
        box(v(x, y - 1.42, z + 1.23), v(0.22, 0.063, 0.27), .lamp);
    }
    for (0..5) |n| {
        const x = m.num(n) * 5.21 - 10.42;
        box(v(x, y, z), v(5.12, 1.46, 1.88), .tram);
        box(v(x, y + 0.77, z), v(3.86, 0.17, 1.26), .tram);
        g.sign(x, y + 0.095, z + 0.95, 2.45, 0.34, .glass);
        box(v(x, y - 0.47, z + 0.95), v(5.1, 0.069, 0.05), .headlamp);
    }
    box(v(13.04, y - 0.12, z), v(0.18, 0.26, 1.82), .headlamp);
}
