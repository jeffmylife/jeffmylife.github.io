// A floating pinball cradled in a brass induction yoke, in camera space.
const m = @import("math.zig");
const g = @import("gallery.zig");
const v = m.v;
const n = m.num;
const hub = v(0.126, 0.014, -0.623);
const tau = 6.2831853;
fn radial(angle: f32) m.Vec {
    return v(@cos(angle), @sin(angle), 0);
}

fn arc(start: f32, end: f32, count: usize, r: f32, thick: f32, z: f32, depth: f32, mat: g.Mat) void {
    const center = hub.add(v(0, 0, z));
    const offset = v(0, 0, -depth);
    var a = radial(start);
    for (1..count + 1) |i| {
        const b = radial(start + (end - start) * n(i) / n(count));
        const inner = center.add(a.mul(r));
        const outer = center.add(a.mul(r + thick));
        const next = center.add(b.mul(r));
        const high = center.add(b.mul(r + thick));
        g.panel(inner, outer, high, next, mat, 1);
        g.panel(inner, next, next.add(offset), inner.add(offset), mat, 0.89);
        g.panel(outer, outer.add(offset), high.add(offset), high, mat, 0.71);
        if (i == 1) g.panel(inner, inner.add(offset), outer.add(offset), outer, mat, 0.58);
        if (i == count) g.panel(next, high, high.add(offset), next.add(offset), mat, 0.71);
        a = b;
    }
}
fn marble(t: f32, a: f32) m.Vec {
    return hub.add(v(@sin(t) * @cos(a), @cos(t), @sin(t) * @sin(a)).mul(0.062));
}
pub fn build() void {
    // A latitude mesh with normals reconstructed from the displaced centre.
    for (0..12) |row| {
        const t0 = n(row) * tau / 24;
        const t1 = n(row + 1) * tau / 24;
        for (0..24) |col| {
            const a = n(col) * tau / 24;
            const b = n(col + 1) * tau / 24;
            g.panel(marble(t0, a), marble(t0, b), marble(t1, b), marble(t1, a), .marble, 1);
        }
    }
    arc(2.64, 6.83, 30, 0.111, 0.026, 0.022, 0.074, .enamel);
    arc(2.64, 6.83, 30, 0.135, 0.009, 0.017, 0.054, .steel);
    arc(2.76, 6.72, 30, 0.109, 0.004, 0.024, 0.004, .rail_light);
    arc(2.78, 6.67, 30, 0.129, 0.004, 0.024, 0.02, .copper);
    for (0..10) |i| {
        const start = 2.65 + n(i) * 0.421;
        arc(start, start + 0.242, 2, 0.116, 0.009, 0.026, 0.005, if (i % 3 == 0) .lamp else .black);
    }
    for (0..3) |i| {
        const a = n(i) * tau / 3;
        arc(a, a + 1.13, 8, 0.084, 0.005, 0.002, 0.006, .armature);
    }
    // Wrapped core, split ceramic rails and a recessed display.
    g.box(hub.add(v(0, -0.178, 0.029)), v(0.145, 0.123, 0.146), .black);
    g.box(hub.add(v(0, -0.194, 0.155)), v(0.147, 0.119, 0.354), .metal);
    g.box(hub.add(v(0, -0.139, 0.085)), v(0.111, 0.046, 0.15), .enamel);
    for ([_]f32{ -1, 1 }) |sign| {
        g.box(hub.add(v(0.069 * sign, -0.172, 0.092)), v(0.021, 0.081, 0.198), .slate);
        g.box(hub.add(v(0.055 * sign, -0.125, 0.091)), v(0.005, 0.005, 0.142), .rail_light);
        g.box(hub.add(v(0.083 * sign, -0.194, 0.144)), v(0.024, 0.105, 0.26), .enamel);
        g.box(hub.add(v(0.084 * sign, -0.189, 0.082)), v(0.03, 0.113, 0.027), .copper);
    }
    const a = hub.add(v(0, -0.115, 0.088));
    g.panel(a.add(v(-0.043, 0, 0.062)), a.add(v(0.043, 0, 0.062)), a.add(v(0.043, 0, -0.062)), a.add(v(-0.043, 0, -0.062)), .gauge, 1);
}
