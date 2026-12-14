// Three rings of real buildings give the skyline parallax as the player
// strafes. Window masks and aerial perspective are generated in the shader.
const g = @import("gallery.zig");
const m = @import("math.zig");
const v = m.v;
const num = m.num;
const box = g.box;
const signs = [_]g.Mat{ .stack_sign, .burst_sign, .grid_sign, .district_sign };

fn tower(x: f32, z: f32, w: f32, h: f32, index: usize) void {
    box(v(x, h * 0.5 - 7, z), v(w, h + 14, w), .tower);
    box(v(x, h + 0.28, z), v(w * 0.86, 0.56, w * 0.87), .metal);
    if (index % 3 == 0) {
        box(v(x, h + 1.4, z), v(w * 0.55, 2.2, w * 0.54), .tower);
        box(v(x, h + 4.5, z), v(0.125, 5.4, 0.125), .black);
        box(v(x, h + 7.2, z), v(0.31, 0.27, 0.31), .beacon);
    } else {
        box(v(x, h - 0.43, z), v(w + 0.06, 0.081, w + 0.06), if (index % 3 == 1) .amber else .mint);
    }
}

fn billboard(x: f32, y: f32, z: f32, w: f32, h: f32, mat: g.Mat) void {
    const d: f32 = if (z < 0) 1 else -1;
    box(v(x, y, z - d * 0.24), v(2 * w + 0.29, 2 * h + 0.35, 0.44), .black);
    g.sign(x, y, z, w * d, h, mat);
    box(v(x, y + h + 0.16, z), v(2 * w, 0.063, 0.24), .steel);
}

fn line(a: m.Vec, b: m.Vec, sag: f32, radius: f32) void {
    var previous = a;
    for (1..17) |i| {
        const t = num(i) / 16;
        const p = a.add(b.sub(a).mul(t)).sub(v(0, sag * t * (1 - t) * 4, 0));
        g.span(previous, p, radius, .black);
        previous = p;
    }
}

fn gantry(z: f32, height: f32) void {
    box(v(0, height, z), v(45, 0.42, 2.42), .metal);
    box(v(0, height + 1.72, z), v(45, 0.26, 1.12), .black);
    box(v(0, height - 0.26, z), v(45, 0.08, 0.73), .steel);
    for (0..20) |i| {
        const x = num(i) * 2.25 - 22.5;
        const dir: f32 = if (i % 2 == 0) 1 else -1;
        g.span(v(x, height + 0.88 - dir * 0.76, z), v(x + 2.25, height + 0.88 + dir * 0.76, z), 0.105, .metal);
        if (i % 4 == 0) box(v(x, height - 0.34, z), v(1.5, 0.11, 1.2), .lamp);
    }
}

pub fn build() void {
    for ([_]f32{ -1, 1 }) |s| {
        const x = 16.8 * s;
        // Two asymmetrical buildings framing the checkpoint.
        const z: f32 = if (s < 0) -10.8 else -15.3;
        tower(x, z, 8.8, if (s < 0) 21.5 else 28, 0);
        box(v(12.36 * s, 8.8, z), v(0.21, 18, 2.37), .metal);
        box(v(12.23 * s, 9.8, z - 0.86), v(0.11, 15, 0.12), .mint);
        const facing = x - 4.64 * s;
        g.panel(v(facing, 3.4, z - 3.6 * s), v(facing, 3.4, z + 3.6 * s), v(facing, 13.3, z + 3.6 * s), v(facing, 13.3, z - 3.6 * s), if (s < 0) .grid_sign else .burst_sign, 1);
        tower(16 * s, 11, 7, 15 + s * 4, 2);
        billboard(16 * s, 7.8, 7.4, 2.68, 4.53, if (s < 0) .district_sign else .stack_sign);
        tower(9.5 * s, -25, 6.7, 16.1 - s * 4.4, 3);
        billboard(9.5 * s, 8.7, -21.43, 2.72, 4.4, if (s < 0) .stack_sign else .district_sign);
        for (0..3) |i| {
            const n = num(i);
            line(v(x, 12.2 + n * 0.45, z), v(15 * s, 9.1 + n * 0.4, 11), 3.04 + n * 0.66, 0.041);
            line(v(16 * s, 16.72 - n * 0.75, z), v(4.72 * s, 6.13, -15.2), 1.9 - n * 0.4, 0.057);
        }
    }
    gantry(-29.5, 10.9);
    gantry(24, 8.3);
    line(v(-15, 13.9, -8), v(13, 16.1, -12), 4.75, 0.065);
    line(v(-15, 14.1, -8.2), v(13, 16.2, -12.4), 4.41, 0.031);

    var rng = m.Rng{ .seed = 324199 };
    for (0..3) |ring| {
        const count = 22 + ring * 11;
        for (0..count) |i| {
            const a = (num(i) + 0.3 * num(ring)) * 6.2831853 / num(count);
            const d = 32 + 16 * num(ring) + rng.signed() * 3;
            const x = @cos(a) * d;
            const z = @sin(a) * d;
            const w = 4.9 + rng.random() * 4.6;
            const h = 7.1 + rng.random() * (22 + 9 * num(ring));
            tower(x, z, w, h, i);
            if (ring == 0 and i % 3 == 1 and @abs(x) > 15) {
                billboard(x, h * 0.53, z + (if (z > 0) -w else w) * 0.52, w * 0.37, 5.42, signs[i % signs.len]);
            }
        }
    }
    box(v(0, 18, 0), v(176, 138, 176), .sky);
}
