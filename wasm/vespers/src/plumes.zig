const m = @import("math.zig");
const Saint = @import("saint.zig").Saint;

// Both fans carry a row of long quills and a second layer of coverts.
// Two damped hinges let the crest follow a turn, recoil, or landing without
// driving combat or advancing the attack random number stream.
pub const count = 56;
pub const Quill = extern struct {
    lift: f32 = -1.03,
    pitch_velocity: f32 = 0,
    sweep: f32 = 1.16,
    yaw_velocity: f32 = 0,
};

pub const Fans = struct {
    quills: [count]Quill = @splat(.{}),
    facing: m.Vec = .{ .z = 1 },
    height: f32 = 0,
    speed: f32 = 0,

    pub fn step(self: *Fans, b: *const Saint, player: m.Vec) void {
        const height = b.body.neck.y;
        const vertical = (height - self.height) / m.dt;
        const turn = m.clamp(self.facing.right().dot(b.face) / m.dt, -6, 6);
        const velocity = b.vel.dot(b.face);
        const drag = m.clamp(velocity * 0.00058 + (velocity - self.speed) * 0.0016, -0.35, 0.87);
        self.facing = b.face;
        self.speed = velocity;
        self.height = height;
        if (b.blaze == 0) return;

        const stoop: f32 = if (b.action == .stagger) 0.54 else 0;
        const release: f32 = if (b.action == .ascend) m.ease((b.clock - 0.41) / 0.57) * (1 - m.ease((b.clock - 1.4) / 1.16)) else 0;
        const brace: f32 = 0.22 * release;
        const fall = b.fall;
        // Lift the train out of the opponent's way if they pass underneath.
        const gap = player.sub(b.pos).flat();
        const tuck = m.ease((325 - gap.length()) / 115) * m.ease((0.43 - b.face.dot(gap.unit())) / 0.7);
        const phase = b.time * 2.37;
        for (&self.quills, 0..) |*q, i| {
            const side: f32 = if (i < count / 2) -1 else 1;
            const n = i % (count / 2);
            const short = n >= 18;
            const u = if (short) (m.num(n - 18) + 0.42) / 10.0 else m.num(n) / 17;
            const opening = m.ease((b.blaze - 0.37 * (1 - u)) * 1.64);
            const ripple = @sin(phase - u * 3.26 + side * 0.67);
            const gather = m.clamp(vertical * 0.00067, -0.35, 0.39);
            const arch = -0.792 + 1.69 * u + 0.075 * ripple + gather;
            const raise = arch + brace - stoop + 0.24 * b.recoil - 0.24 * drag;
            const lift = m.mix(-1.03, m.mix(raise, 0.38 + u * 0.85, tuck), opening * (1 - fall));
            const angle: f32 = if (short) 0.057 else 0.219;
            const wind = angle + 0.084 * ripple + 0.3 * (1 - u) + 0.072 * side * turn - release * 0.36;
            const sweep = m.mix(1.16, m.mix(wind + drag - 0.18 * b.recoil, -0.15, tuck), opening * (1 - 0.71 * fall));
            const freq: f32 = (if (short) @as(f32, 17.9) else 12.3) - 3.5 * u;
            q.pitch_velocity += m.dt * freq * ((lift - q.lift) * freq - 1.06 * q.pitch_velocity);
            q.yaw_velocity += m.dt * freq * ((sweep - q.sweep) * freq - 1.23 * q.yaw_velocity);
            q.lift += m.dt * q.pitch_velocity;
            q.sweep += m.dt * q.yaw_velocity;
        }
    }
};
