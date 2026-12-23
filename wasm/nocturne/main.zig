// Fixed-capacity walk surfaces. The nave and bridges meet on level landings.
// Walking, pointing and the guide all query this same continuous field.
const vespers = @import("vespers");

export fn vigil(blaze: f32, gaze: f32) void {
    vespers.vigil(blaze, gaze);
}

const Strip = struct {
    x: f32,
    z: f32,
    ux: f32,
    uz: f32,
    len: f32,
    half: f32,
    h: f32,
    y: f32,
    flat: f32,
    fn along(s: Strip, x: f32, z: f32) f32 {
        return s.ux * (x - s.x) + s.uz * (z - s.z);
    }
    fn margin(s: Strip, x: f32, z: f32) f32 {
        const a = s.along(x, z);
        const b = s.ux * (z - s.z) - s.uz * (x - s.x);
        return @min(a, s.len - a, s.half - @abs(b));
    }
};
const Disc = struct {
    x: f32,
    z: f32,
    r: f32,
    h: f32,
    fn margin(d: Disc, x: f32, z: f32) f32 {
        const dx = x - d.x;
        const dz = z - d.z;
        return d.r - @sqrt(dx * dx + dz * dz);
    }
};
var discs: [16]Disc = undefined;
var strips: [24]Strip = undefined;
var pillars: [160]Disc = undefined;
var nd: usize = 0;
var ns: usize = 0;
var np: usize = 0;

export fn clear() void {
    nd = 0;
    ns = 0;
    np = 0;
}
export fn circle(x: f32, z: f32, r: f32, h: f32) void {
    if (nd >= discs.len) return;
    discs[nd] = .{ .x = x, .z = z, .r = r, .h = h };
    nd += 1;
}
export fn strip(x: f32, z: f32, ux: f32, uz: f32, len: f32, half: f32, h: f32, y: f32, flat: f32) void {
    if (ns >= strips.len) return;
    strips[ns] = .{ .x = x, .z = z, .ux = ux, .uz = uz, .len = len, .half = half, .h = h, .y = y, .flat = flat };
    ns += 1;
}
export fn block(x: f32, z: f32, r: f32) void {
    if (np >= pillars.len) return;
    pillars[np] = .{ .x = x, .z = z, .r = r, .h = 0 };
    np += 1;
}
export fn height(x: f32, z: f32) f32 {
    for (discs[0..nd]) |d| if (d.margin(x, z) >= 0) return d.h;
    for (strips[0..ns]) |s| {
        if (s.margin(x, z) < -0.001) continue;
        if (s.h == s.y) return s.h;
        const slope = @min(1, @max(0, (s.along(x, z) - s.flat) / (s.len - 2 * s.flat)));
        return s.h + (s.y - s.h) * slope;
    }
    return 0;
}
export fn clearance(x: f32, z: f32) f32 {
    var best: f32 = -1000;
    for (discs[0..nd]) |d| best = @max(best, d.margin(x, z));
    for (strips[0..ns]) |s| best = @max(best, s.margin(x, z));
    if (best < -1) return best;
    for (pillars[0..np]) |p| {
        if (@abs(x - p.x) > p.r + best or @abs(z - p.z) > p.r + best) continue;
        best = @min(best, -p.margin(x, z));
    }
    return best;
}

const Walker = extern struct { x: f32 = 0, z: f32 = 0, vx: f32 = 0, vz: f32 = 0 };
var at: Walker = .{};
export fn location() *const Walker {
    return &at;
}
export fn warp(x: f32, z: f32) void {
    if (clearance(x, z) >= 0) at = .{ .x = x, .z = z };
}

fn slide(dx: f32, dz: f32) void {
    const x = at.x + dx;
    const z = at.z + dz;
    const margin = clearance(x, z);
    if (margin >= 0) {
        at.x = x;
        at.z = z;
        return;
    }
    // Remove only the inward component, including on circular edges.
    const eps = 0.002;
    const nx = clearance(x + eps, z) - clearance(x - eps, z);
    const nz = clearance(x, z + eps) - clearance(x, z - eps);
    const len = @sqrt(nx * nx + nz * nz);
    if (len > 0.00001) {
        const tx = x + nx * (0.0002 - margin) / len;
        const tz = z + nz * (0.0002 - margin) / len;
        if (clearance(tx, tz) >= 0) {
            at.x = tx;
            at.z = tz;
            return;
        }
    }
    // At a seam between two strips the normal may not be unique.
    if (clearance(x, at.z) >= 0) at.x = x;
    if (clearance(at.x, z) >= 0) at.z = z;
}
export fn move(dx: f32, dz: f32, dt: f32) void {
    var remaining = @min(dt, 0.1);
    while (remaining > 0) {
        const step = @min(remaining, 1.0 / 120.0);
        remaining -= step;
        const a = step * (if (dx == 0 and dz == 0) @as(f32, 25) else 15);
        at.vx += (dx - at.vx) * a;
        at.vz += (dz - at.vz) * a;
        slide(at.vx * step, at.vz * step);
    }
}
