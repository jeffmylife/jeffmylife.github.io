// The storm runs on the same fixed clock as the payloads. Focus gives the
// player more real time to move. A mark is an immutable point, never homing.
const m = @import("math.zig");
const arena = @import("arena.zig");
const dt = @import("soft.zig").dt;
const Vec = m.Vec;

pub const Phase = enum(u8) { calm, mark, discharge, sweep };
pub const Outcome = enum { none, warning, hit, evade };
pub const radius = 3.1;
pub const clearance = 0.67;
pub const afterglow = 0.58;
const start_z = arena.intake - 0.75;

pub const Storm = struct {
    phase: Phase = .calm,
    clock: f32 = 3.35,
    duration: f32 = 0,
    point: Vec = .{},
    pace: f32 = 0,
    passed: bool = false,
    count: u8 = 0,

    pub fn unsafe(self: *const Storm, eye: Vec) bool {
        if (self.phase == .sweep)
            return !self.passed and eye.y - arena.eye_height < clearance;
        const dx = eye.x - self.point.x;
        const dz = eye.z - self.point.z;
        return self.phase == .mark and dx * dx + dz * dz < radius * radius;
    }

    pub fn pending(self: *const Storm) bool {
        return self.phase == .mark or (self.phase == .sweep and !self.passed);
    }

    pub fn tick(self: *Storm, wave: u8, eye: Vec) Outcome {
        const w = m.num(wave);
        self.clock -= dt;
        switch (self.phase) {
            .calm => {
                if (self.clock > 0) return .none;
                const sweep = wave > 1 and (self.count + wave) % 3 == 0;
                self.count +%= 1;
                self.passed = false;
                self.point = m.v(eye.x, arena.floor(eye.x), eye.z);
                if (sweep) {
                    self.phase = .sweep;
                    self.point.z = start_z;
                    self.pace = 8.1 + w * 0.78;
                    self.duration = 0.94;
                } else {
                    self.phase = .mark;
                    self.duration = 1.94 - 0.15 * w;
                }
                self.clock = self.duration;
                return .warning;
            },
            .mark => {
                if (self.clock > 0) return .none;
                const hit = self.unsafe(eye);
                self.phase = .discharge;
                self.clock = afterglow;
                return if (hit) .hit else .evade;
            },
            .discharge => {
                if (self.clock <= 0) {
                    self.phase = .calm;
                    self.clock = 3.6 - 0.41 * w;
                }
            },
            .sweep => {
                if (self.clock > 0) return .none;
                self.point.z += self.pace * dt;
                if (!self.passed and self.point.z >= eye.z) {
                    const hit = self.unsafe(eye);
                    self.passed = true;
                    return if (hit) .hit else .evade;
                }
                if (self.point.z > arena.back) {
                    self.phase = .calm;
                    self.clock = 2.9 - 0.35 * w;
                }
            },
        }
        return .none;
    }
};

const Stream = @import("mesh.zig").Stream;
const v = m.v;
const tau = 6.2831853;

fn bolt(s: *Stream, a: Vec, b: Vec, side: Vec, width: f32, seed: *m.Rng, energy: f32, material: f32) void {
    var previous = a;
    const axis = b.sub(a);
    const edge = side.mul(width);
    for (1..17) |i| {
        const t = m.num(i) / 16;
        const drift = v(seed.signed(), seed.signed(), seed.signed()).mul(@min(1, 4 * (1 - t)) * width * 2.3);
        const p = a.add(axis.mul(t)).add(drift);
        s.quad(previous.sub(edge), previous.add(edge), p.add(edge), p.sub(edge), material, energy);
        previous = p;
    }
}

// All translucent fields share one additive draw with the player's tracers.
// The cylinder stays at the original mark when the player moves away.
pub fn pack(self: *const Storm, s: *Stream, player: *const arena.Player, time: f32) void {
    if (self.phase == .calm) return;
    const side = v(1, 0, 0).rotate(player.yaw, 0);
    var seed = m.Rng{ .seed = @as(u32, @intFromFloat(time * 24)) +% 891 };
    if (self.phase == .sweep) {
        const z = @max(arena.intake + 0.9, self.point.z);
        const a = v(-6.1, 0.38, z);
        const b = v(6.1, 0.38, z);
        const up = v(0, 1, 0);
        const height = up.mul(clearance);
        const base = v(0, -0.38, 0);
        s.quad(a.add(base), b.add(base), b.add(height), a.add(height), 162, 1);
        // A standing curtain edge, plus sparks running along its leading lip.
        s.quad(a.sub(height), a.add(height), b.add(height), b.sub(height), 164, 0.61);
        bolt(s, a, b, up, 0.09, &seed, 1, 164);
        bolt(s, a, b, up, 0.054, &seed, 1, 164);
        return;
    }
    const origin = self.point;
    const discharge = self.phase == .discharge;
    const energy = if (discharge) self.clock / afterglow else 1 - self.clock / self.duration;
    const base_y = v(0, -0.3, 0);
    const r = if (discharge) radius * (1 - energy * energy * energy) else radius;
    var prev = v(r, 0, 0);
    for (1..49) |i| {
        const a = m.num(i) * tau / 48;
        const d = v(@cos(a) * r, 0, @sin(a) * r);
        const p = v(origin.x + prev.x, arena.floor(origin.x + prev.x), origin.z + prev.z);
        const q = v(origin.x + d.x, arena.floor(origin.x + d.x), origin.z + d.z);
        const up = v(0, 1.5 + 0.77 * energy, 0);
        s.quad(p.add(base_y), q.add(base_y), q.add(up), p.add(up), 160, if (discharge) energy else 0.5 + 0.45 * energy);
        if (!discharge and i % 6 == 0) {
            const w = side.mul(0.045);
            const high = v(0, 14, 0);
            s.quad(p.sub(w), p.add(w), p.add(w).add(high), p.sub(w).add(high), 165, 0.24 + energy * 0.38);
        }
        prev = d;
    }
    if (!discharge) return;
    const top = origin.add(v(-1.3, 17, 1.6));
    bolt(s, origin, top, side, 0.16, &seed, energy, 161);
    bolt(s, origin, top, side, 0.32, &seed, energy * 0.34, 161);
    const w = side.mul(0.86);
    s.quad(origin.sub(w), origin.add(w), top.add(w), top.sub(w), 161, energy * energy * 0.45);
    for (0..5) |i| {
        const dx = @cos(m.num(i) * 1.25) * 2.72;
        const dz = @sin(m.num(i) * 1.25) * 2.72;
        const p = v(origin.x + dx, arena.floor(origin.x + dx), origin.z + dz);
        bolt(s, p, origin.add(v(0, 2.3 + seed.random() * 3.8, 0)), side, 0.097, &seed, energy * 0.91, 161);
    }
}

// Broken hoops distinguish the last carrier from ordinary payloads even
// when it is frozen, turned away from the camera or behind another body.
pub fn crown(s: *Stream, center: Vec, size: f32, time: f32, health: f32) void {
    for ([_]f32{ -1, 1 }) |dir| {
        const tilt = dir * (0.43 + 0.14 * @sin(time * 2.3));
        const heading = time * 0.8 * dir;
        var prev = v(1, 0, 0).rotate(heading, tilt);
        const r = size * (1.5 + dir * 0.07);
        for (1..65) |i| {
            const angle = m.num(i) * tau / 64;
            const d = v(@cos(angle), 0, @sin(angle)).rotate(heading, tilt);
            if (i % 16 < 13) {
                const w: f32 = if (i % 16 < 3) 0.105 else 0.052;
                s.quad(center.add(prev.mul(r - w)), center.add(prev.mul(r + w)), center.add(d.mul(r + w)), center.add(d.mul(r - w)), 163, if (m.num(i) <= health * 64) 1 else 0.19);
            }
            prev = d;
        }
    }
}
