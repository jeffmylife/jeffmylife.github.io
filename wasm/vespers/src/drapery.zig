const m = @import("math.zig");
const Vec = m.Vec;
const Skeleton = @import("rig.zig").Skeleton;

fn constrain(a: *Vec, b: *Vec, length: f32, stiffness: f32, fixed: bool) void {
    const diff = b.sub(a.*);
    const offset = diff.mul(stiffness * (1 - length / @max(0.001, diff.length())));
    if (!fixed) a.* = a.add(offset.mul(0.5));
    b.* = b.sub(offset.mul(if (fixed) 1 else 0.5));
}

pub const rows = 13;
pub const cols = 17;
const Count = rows * cols;
// The visible fabric is an indexed mesh of these particles. The collar is
// pinned, the rest is constrained along warp, weft, bias and bending springs.
pub const Mantle = struct {
    pos: [Count]Vec = undefined,
    last: [Count]Vec = undefined,
    ready: bool = false,

    pub fn step(self: *Mantle, body: *const Skeleton, time: f32, giant: bool, blaze: f32) void {
        const size: f32 = if (giant) 2.38 else 1;
        const length: f32 = if (giant) 335 else 115;
        const height = length / (rows - 1);
        const f = body.chest;
        const anchor = body.neck.local(f, 0, -3 * size, -12 * size);
        const wind = 0.34 + 0.26 * @sin(time * 1.87) + 0.74 * blaze;
        const flowing = m.v((if (giant) @as(f32, 0.9) else 0.37) + blaze * 0.56, 1 - 0.85 * blaze, 0.33 * @cos(time * 0.82)).sub(f.mul(wind));
        for (0..rows) |j| {
            const t = m.num(j) / (rows - 1);
            const flutter = @sin(time * 7.6 - t * 7.9);
            for (0..cols) |i| {
                const k = i + cols * j;
                const u = m.num(i) / (cols - 1) * 2 - 1;
                const spread: f32 = if (giant) 28 else 21;
                const base = anchor.local(f, u * size * (spread + t * 28), size * 6 * u * u, size * (8 * u * u - 2));
                if (!self.ready or j == 0) {
                    const init = base.local(f, 19 * t * size, length * t * 0.78, -length * t * 0.56 + 4 * size * @sin(u * 12));
                    self.pos[k] = init;
                    self.last[k] = init;
                    continue;
                }
                const p = self.pos[k];
                const vel = p.sub(self.last[k]).mul(0.978);
                const ripple = 0.39 * @sin(u * 4 + time * 5 - t * 6) + 0.43 * flutter;
                const force = flowing.local(f, ripple * t, 0.47 * ripple, ripple * 0.6 - 0.41);
                self.last[k] = p;
                self.pos[k] = p.add(vel).add(force.mul(0.1 * size));
            }
        }
        self.ready = true;
        for (0..4) |_| {
            for (1..rows) |j| {
                const t = m.num(j) / (rows - 1);
                const width = size * ((if (giant) @as(f32, 3.98) else 2.8) + 4.2 * t);
                const diag = @sqrt(height * height + width * width);
                for (0..cols) |i| {
                    const k = j * cols + i;
                    const p = &self.pos[k];
                    constrain(&self.pos[k - cols], p, height, 0.97, j == 1);
                    if (i > 0) {
                        constrain(&self.pos[k - 1], p, width, 0.91, false);
                        constrain(&self.pos[k - 1 - cols], p, diag, 0.26, j == 1);
                    }
                    if (i + 1 < cols) constrain(&self.pos[k + 1 - cols], p, diag, 0.26, j == 1);
                    if (i > 1) constrain(&self.pos[k - 2], p, width * 1.93, 0.51, false);
                    if (j > 1) constrain(&self.pos[k - 2 * cols], p, height * 1.94, 0.37, j == 2);
                    // An analytical back plane prevents the cape from being
                    // pulled through the cuirass or reversing through the legs.
                    const root = body.neck.lerp(body.hip, @min(t * 2.8, 1));
                    const inset = p.sub(root).dot(f) + size * (11 + 3 * t);
                    if (inset > 0) p.* = p.sub(f.mul(inset));
                    p.y = @min(p.y, -1.5);
                }
            }
        }
        // A bias or collision correction can stretch a previously solved
        // warp spring. Finish from the fixed collar outward, limiting tensile
        // strain and removing the correction from the Verlet velocity.
        for (cols..Count) |i| {
            const a = self.pos[i - cols];
            const p = self.pos[i];
            const delta = p.sub(a);
            const limit = height * 1.055;
            if (delta.dot(delta) > limit * limit) {
                self.pos[i] = a.add(delta.limited(limit));
                self.last[i] = self.last[i].add(self.pos[i].sub(p));
            }
        }
    }
};

pub const links = 13;
pub const Chain = struct {
    pos: [links]Vec = undefined,
    last: [links]Vec = undefined,
    ready: bool = false,

    pub fn step(self: *Chain, anchor: Vec, spacing: f32, time: f32, kick: Vec, face: Vec) void {
        // A blow can move a shoulder several links in a tick. Transport the
        // excess anchor displacement without injecting it as free momentum.
        const travel = if (self.ready) anchor.sub(self.pos[0]) else Vec{};
        const carry = travel.sub(travel.limited(spacing));
        self.pos[0] = anchor;
        for (1..links) |i| {
            if (!self.ready) {
                self.pos[i] = anchor.add(m.down.mul(spacing * m.num(i)));
                self.last[i] = self.pos[i];
            }
            const p = self.pos[i];
            const vel = p.sub(self.last[i]).mul(0.989).limited(spacing * 1.65);
            self.last[i] = p.add(carry);
            self.pos[i] = self.last[i].add(vel).add(m.v(@sin(time * 3.6) * 0.017, 0.112, 0.005)).add(kick);
        }
        self.ready = true;
        for (0..7) |_| {
            for (1..links) |i| {
                const p = &self.pos[i];
                constrain(&self.pos[i - 1], p, spacing, 1, i == 1);
                const dz = p.sub(anchor).dot(face);
                if (dz < -4) p.* = p.add(face.mul(-4 - dz));
                p.y = @min(p.y, -12);
            }
        }
        // Links can swivel or fold, but the solver must never create slack by
        // stretching the metal. Project in order so later corrections cannot
        // lengthen any of the links closer to the shoulder.
        for (1..links) |i| {
            const prev = self.pos[i - 1];
            const offset = self.pos[i].sub(prev);
            self.pos[i] = prev.add(offset.limited(spacing));
        }
    }
};
