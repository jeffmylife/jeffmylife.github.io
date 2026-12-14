// Camera-space pulse instrument. Cross sections run along the optical axis,
// with inset seams and a separate graphite jacket around the induction core.
const m = @import("math.zig");
const v = m.v;
const Vec = m.Vec;
const g = @import("gallery.zig");
const Mat = g.Mat;
const box = g.box;

fn section(x: f32, y: f32, z: f32, w: f32, h: f32, r: f32) [8]Vec {
    return .{
        v(x + w - r, y + h, z), v(x - w + r, y + h, z),
        v(x - w, y + h - r, z), v(x - w, y - h + r, z),
        v(x - w + r, y - h, z), v(x + w - r, y - h, z),
        v(x + w, y - h + r, z), v(x + w, y + h - r, z),
    };
}

fn sleeve(x: f32, y: f32, z: f32, length: f32, w: f32, h: f32, r: f32, taper: f32, mat: Mat) void {
    const near = section(x, y, z, w, h, r);
    const far = section(x, y, z - length, w * taper, h * taper, r * taper);
    for (0..8) |i| {
        const j = (i + 1) % 8;
        g.panel(near[i], far[i], far[j], near[j], mat, 1);
    }
    g.panel(near[0], near[1], near[2], near[7], mat, 1);
    g.panel(near[7], near[2], near[3], near[6], mat, 1);
    g.panel(near[6], near[3], near[4], near[5], mat, 1);
}

fn collar(z: f32, length: f32, radius: f32, mat: Mat) void {
    const center = v(0, 0, z);
    const end = v(0, 0, z - length);
    var prev = v(radius, 0, 0);
    for (1..21) |i| {
        const t = m.num(i) * 0.31415927;
        const d = v(radius * @cos(t), radius * @sin(t), 0);
        g.panel(center.add(prev), end.add(prev), end.add(d), center.add(d), mat, 1);
        g.panel(center.add(prev.mul(0.72)), center.add(prev), center.add(d), center.add(d.mul(0.72)), mat, 1);
        prev = d;
    }
}

pub fn build() void {
    // The spine, forward lens assembly and copper focus rings.
    sleeve(0, 0, -0.11, 0.88, 0.066, 0.071, 0.025, 0.71, .black);
    collar(-0.76, 0.255, 0.065, .metal);
    collar(-0.98, 0.06, 0.073, .steel);
    collar(-0.954, 0.018, 0.074, .amber);
    collar(-0.84, 0.11, 0.077, .enamel);
    collar(-0.81, 0.03, 0.079, .copper);
    collar(-0.75, 0.058, 0.074, .black);
    collar(-0.491, 0.26, 0.057, .lens);
    for (0..7) |i| {
        const z = -0.529 - 0.033 * m.num(i);
        collar(z, 0.018, 0.067, .copper);
        collar(z - 0.019, 0.007, 0.062, .amber);
    }

    // Split flanks, leaving the emissive core visible from above.
    for ([_]f32{ -1, 1 }) |s| {
        sleeve(0.073 * s, 0.004, -0.415, 0.46, 0.022, 0.075, 0.015, 0.74, .enamel);
        sleeve(0.073 * s, 0.004, -0.4, 0.026, 0.023, 0.076, 0.014, 1, .metal);
        box(v(0.071 * s, 0.078, -0.523), v(0.01, 0.008, 0.159), .slate);
        box(v(0.071 * s, 0.083, -0.554), v(0.005, 0.003, 0.071), .lamp);
        for (0..5) |i| {
            box(v(0.093 * s, 0.022, -0.465 - m.num(i) * 0.028), v(0.005, 0.048, 0.012), .metal);
        }
        sleeve(0.038 * s, 0.072, -0.782, 0.081, 0.011, 0.022, 0.005, 0.67, .black);
        box(v(0.038 * s, 0.083, -0.78), v(0.01, 0.006, 0.005), .mint);
    }
    sleeve(0, -0.058, -0.275, 0.51, 0.073, 0.052, 0.019, 0.78, .slate);

    // Stepped rear housing and recessed status display.
    sleeve(0, 0, -0.364, 0.142, 0.086, 0.088, 0.028, 0.94, .metal);
    sleeve(0, 0, -0.322, 0.043, 0.097, 0.091, 0.029, 1, .enamel);
    sleeve(0, 0, -0.308, 0.014, 0.096, 0.09, 0.029, 1, .copper);
    sleeve(0, 0, -0.299, 0.009, 0.094, 0.089, 0.029, 1, .black);
    sleeve(0, 0, -0.189, 0.11, 0.086, 0.081, 0.022, 1.1, .enamel);
    sleeve(0, 0, -0.12, 0.07, 0.079, 0.068, 0.027, 1, .metal);
    sleeve(0, 0.073, -0.267, 0.174, 0.046, 0.024, 0.011, 1, .black);
    g.panel(v(-0.038, 0.098, -0.278), v(0.038, 0.098, -0.278), v(0.038, 0.098, -0.422), v(-0.038, 0.098, -0.422), .gauge, 1);
    g.panel(v(-0.096, 0.013, -0.288), v(-0.088, 0.013, -0.199), v(-0.088, 0.046, -0.199), v(-0.096, 0.046, -0.288), .instrument_sign, 1);
}
