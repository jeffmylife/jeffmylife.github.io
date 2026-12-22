const m = @import("math.zig");
const Vec = m.Vec;
const Skeleton = @import("rig.zig").Skeleton;

inline fn constrain(a: *Vec, b: *Vec, length: f32, stiffness: f32, fixed: bool) void {
    const diff = b.sub(a.*);
    const offset = diff.mul(stiffness * (1 - length / @max(0.001, diff.length())));
    if (!fixed) a.* = a.add(offset.mul(0.5));
    b.* = b.sub(offset.mul(if (fixed) 1 else 0.5));
}

// Both the collar pins and the other fighter's fabric contacts follow
// the displayed roll about the hip. The limb solver stays in body space.
pub const Roll = struct {
    center: Vec,
    dir: Vec,
    sine: f32,
    cosine: f32,

    pub fn init(body: *const Skeleton, dir: Vec) Roll {
        return .{ .center = body.hip, .dir = dir, .sine = @sin(body.roll), .cosine = @cos(body.roll) };
    }
    fn transform(self: Roll, p: Vec) Vec {
        const local = p.sub(self.center);
        const x = local.dot(self.dir);
        const rotated = p.add(self.dir.mul(x * (self.cosine - 1) - local.y * self.sine));
        return rotated.at(@min(-1.5, self.center.y + x * self.sine + local.y * self.cosine));
    }
};

pub const Guard = struct {
    hip: Vec,
    head: Vec,
    neck: Vec,
    grip: Vec,

    pub fn pose(p: *const Skeleton, roll: ?Roll) Guard {
        return .{
            .hip = p.hip,
            .head = if (roll) |r| r.transform(p.head) else p.head,
            .neck = if (roll) |r| r.transform(p.neck) else p.neck,
            .grip = if (roll) |r| r.transform(p.grip) else p.grip,
        };
    }
};

pub const rows = 13;
pub const cols = 17;
const Count = rows * cols;
// The visible fabric is an indexed mesh of these particles. The collar is
// pinned, the rest is constrained along warp, weft, bias and bending springs.
pub const Mantle = struct {
    pos: [Count]Vec = undefined,
    last: [Count]Vec = undefined,
    ready: bool = false,

    pub fn step(self: *Mantle, body: *const Skeleton, time: f32, blaze: f32, roll: ?Roll, other: ?Guard) void {
        const giant = other != null;
        const size: f32 = if (giant) 2.38 else 1;
        const length: f32 = if (giant) 335 else 115;
        const height = length / (rows - 1);
        const f = body.chest;
        const anchor = body.neck.local(f, 0, -3 * size, -12 * size);
        // The pilgrim can roll behind the saint. Deflect the train around
        // their helmet and raised guard, with no impulse on the player.
        const obstacles = if (other) |p| blk: {
            const gap = p.head.sub(anchor);
            if (gap.dot(f) > 106 or gap.dot(gap) > 460 * 460) break :blk null;
            break :blk [_]Capsule{
                Capsule.segment(p.hip, p.head, 33),
                Capsule.segment(p.neck, p.grip, 24),
            };
        } else null;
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
                    var init = base.local(f, 19 * t * size, length * t * 0.78, -length * t * 0.56 + 4 * size * @sin(u * 12));
                    // Rotate only the pins. The tail retains its incoming
                    // momentum and can drag across the stone on a roll.
                    if (roll) |r| init = r.transform(init);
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
                    if (roll != null) {
                        const from_hip = p.sub(body.hip);
                        if (from_hip.dot(from_hip) < 24 * 24) p.* = body.hip.add(from_hip.unit().mul(24));
                    } else {
                        const root = body.neck.lerp(body.hip, @min(t * 2.8, 1));
                        const inset = p.sub(root).dot(f) + size * (11 + 3 * t);
                        if (inset > 0) p.* = p.sub(f.mul(inset));
                    }
                    if (obstacles) |contacts| {
                        inline for (contacts) |c| p.* = c.resolve(p.*);
                    }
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

// Split vestments hang from the waist. Each panel has two free edges and
// collides with the leg capsules, so the long hem follows the giant's stride
// instead of rotating like a rigid cone. Positive Y is down.
pub const panels = 7;
pub const across = 7;
pub const along = 12;
const panel_size = across * along;
const cloth_size = panels * panel_size;

// Precompute the capsules once per pose, avoiding four
// unbounded segments for every point of every constraint iteration.
const Capsule = struct {
    base: Vec,
    direction: Vec,
    inv_length_sq: f32,
    radius: f32,
    top: f32,
    bottom: f32,
    fn segment(a: Vec, b: Vec, r: f32) Capsule {
        const d = b.sub(a);
        return .{ .base = a, .direction = d, .inv_length_sq = 1 / @max(0.001, d.dot(d)), .radius = r, .top = @min(a.y, b.y) - r, .bottom = @max(a.y, b.y) + r };
    }
    inline fn resolve(c: Capsule, p: Vec) Vec {
        if (p.y < c.top or p.y > c.bottom) return p;
        const v = p.sub(c.base);
        const at = m.sat(v.dot(c.direction) * c.inv_length_sq);
        const d = v.sub(c.direction.mul(at));
        const r2 = d.dot(d);
        if (r2 >= c.radius * c.radius) return p;
        return p.add(d.mul(c.radius / @sqrt(@max(0.000001, r2)) - 1));
    }
};

pub const Vestments = struct {
    pos: [cloth_size]Vec = undefined,
    last: [cloth_size]Vec = undefined,
    ready: bool = false,

    pub fn step(self: *Vestments, b: *const Skeleton, time: f32, blaze: f32) void {
        const waist = b.hip.lerp(b.neck, 0.15);
        const legs = [_]Capsule{
            Capsule.segment(b.right_hip, b.right_knee, 25),
            Capsule.segment(b.left_hip, b.left_knee, 25),
            Capsule.segment(b.right_knee, b.right_foot, 21),
            Capsule.segment(b.left_knee, b.left_foot, 21),
        };
        const direction = b.face.lerp(b.chest, 0.24).unit();
        for (0..panels) |i| {
            const section = i * panel_size;
            const angle = m.num(i) * (2 * m.pi / panels);
            const radius = direction.yaw(angle);
            const length: f32 = switch (i) {
                0 => 136,
                1, 6 => 114,
                2, 5 => 166,
                else => 191,
            };
            const rope = length / (along - 1);
            const width: f32 = if (i == 0) 0.73 else 0.97;
            const wind = m.v(0.046 + 0.048 * blaze, 0.14 - 0.034 * blaze, 0.011 * @cos(time * 2.4 + angle)).sub(direction.mul(0.054));
            for (0..across) |j| {
                const u = m.num(j) / (across - 1) - 0.5;
                const edge = direction.yaw(angle + width * u);
                const anchor = waist.add(edge.mul(39 + 3 * @sin(21 * u + angle)));
                const shift = if (self.ready) anchor.sub(self.pos[section + j]) else Vec{};
                for (0..along) |k| {
                    const v = m.num(k) / (along - 1);
                    const n = section + k * across + j;
                    if (k == 0 or !self.ready) {
                        self.pos[n] = anchor.add(m.down.mul(length * 0.958 * v)).add(edge.mul(25 * v));
                        self.last[n] = self.pos[n];
                        continue;
                    }
                    const now = self.pos[n];
                    const vel = now.sub(self.last[n]).limited(10).mul(0.975);
                    const flutter = @sin(time * 7 - v * 8 + u + angle) * 0.033;
                    const drive = wind.add(radius.mul(0.034 + flutter * v));
                    const swept = shift.mul(0.28 * (1 - v) + 0.08);
                    self.last[n] = now.add(swept);
                    self.pos[n] = now.add(vel).add(swept).add(drive);
                }
            }
            for (0..3) |_| {
                for (1..along) |k| {
                    const v = m.num(k) / (along - 1);
                    const weft = (40 + 38 * v) * width / (across - 1);
                    const bias = @sqrt(rope * rope + weft * weft);
                    for (0..across) |j| {
                        const n = section + k * across + j;
                        const x = &self.pos[n];
                        constrain(&self.pos[n - across], x, rope, 0.97, k == 1);
                        if (j > 0) {
                            constrain(&self.pos[n - 1], x, weft, 0.89, false);
                            constrain(&self.pos[n - across - 1], x, bias, 0.29, k == 1);
                        }
                        if (j + 1 < across) constrain(&self.pos[n + 1 - across], x, bias, 0.29, k == 1);
                        if (k > 1) constrain(&self.pos[n - 2 * across], x, rope * 1.93, 0.36, k == 2);
                        inline for (legs) |leg| x.* = leg.resolve(x.*);
                        const dist = x.sub(waist).dot(radius);
                        const stop = 31 * (1 - v);
                        if (dist < stop) x.* = x.add(radius.mul(stop - dist));
                        x.y = @min(-2, x.y);
                    }
                }
            }
            for (across..panel_size) |j| {
                const n = section + j;
                const last = self.pos[n - across];
                const before = self.pos[n];
                self.pos[n] = last.add(before.sub(last).limited(rope * 1.07));
                self.last[n] = self.last[n].add(self.pos[n].sub(before));
            }
        }
        self.ready = true;
    }
};
