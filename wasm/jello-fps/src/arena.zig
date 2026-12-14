const m = @import("math.zig");
const Vec = m.Vec;
const v = m.v;

pub const width = 10;
pub const intake = -15;
pub const back = 12;
pub const gate = 9.5;
pub const height = 10;
pub const gravity = 19;
pub const eye_height = 1.72;

pub fn confine(p: *Vec) void {
    p.x = m.clamp(p.x, -width, width);
    p.y = m.clamp(p.y, 0, height);
    p.z = m.clamp(p.z, intake, back);
}

pub const Player = struct {
    eye: Vec = v(0, eye_height, 8),
    velocity: Vec = .{},
    yaw: f32 = 0,
    pitch: f32 = -0.025,
    stride: f32 = 0,

    pub fn forward(self: *const Player) Vec {
        return v(0, 0, -1).rotate(self.yaw, self.pitch);
    }
    pub fn move(self: *Player, dt: f32, strafe: f32, ahead: f32, jump: bool) void {
        const input = v(strafe, 0, -ahead).limited(1);
        const desired = input.rotate(self.yaw, 0).mul(7.8);
        const ease = @min(1, dt * 20);
        self.velocity.x += ease * (desired.x - self.velocity.x);
        self.velocity.z += ease * (desired.z - self.velocity.z);
        if (jump and self.eye.y <= eye_height) self.velocity.y = 7.6;
        self.velocity.y -= dt * 22;
        self.eye = self.eye.add(self.velocity.mul(dt));
        // Leave a walkable apron behind the gate to catch late runners.
        self.eye.x = m.clamp(self.eye.x, -width + 0.55, width - 0.55);
        self.eye.z = m.clamp(self.eye.z, intake + 1.25, back - 0.65);
        if (self.eye.y <= eye_height) {
            self.eye.y = eye_height;
            self.velocity.y = 0;
            self.stride += @sqrt(self.velocity.length2()) * dt * 1.65;
        }
    }
};
