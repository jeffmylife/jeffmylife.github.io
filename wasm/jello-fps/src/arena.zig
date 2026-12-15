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
const jump_gravity = 22;
pub const front_limit = intake + 1.25;
pub const back_limit = back - 0.65;
pub const bank = 4.95;
pub const ridge = 7.45;
pub const raised = 1.55;
// A pair of banks slopes up to the dry catwalks. Player feet, lattice
// nodes, sparks, ground projections and the static mesh use this profile.
pub inline fn floor(x: f32) f32 {
    return m.clamp((@abs(x) - bank) * (raised / (ridge - bank)), 0, raised);
}

pub fn confine(p: *Vec) void {
    p.x = m.clamp(p.x, -width, width);
    p.y = m.clamp(p.y, floor(p.x), height);
    p.z = m.clamp(p.z, intake, back);
}

pub const Player = struct {
    eye: Vec = v(0, eye_height, 8.7),
    velocity: Vec = .{},
    yaw: f32 = 0,
    pitch: f32 = 0.104,
    stride: f32 = 0,

    pub fn forward(self: *const Player) Vec {
        return v(0, 0, -1).rotate(self.yaw, self.pitch);
    }
    pub fn grounded(self: *const Player) bool {
        return self.eye.y <= eye_height + floor(self.eye.x) + 0.001;
    }
    pub fn boosted(self: *const Player) bool {
        return !self.grounded() or @abs(self.eye.x) >= ridge;
    }
    pub fn move(self: *Player, dt: f32, strafe: f32, ahead: f32, jump: bool) void {
        const grounded_before = self.grounded();
        const input = v(strafe, 0, -ahead).limited(1);
        const desired = input.rotate(self.yaw, 0).mul(7.8);
        const ease = @min(1, dt * 20);
        self.velocity.x += ease * (desired.x - self.velocity.x);
        self.velocity.z += ease * (desired.z - self.velocity.z);
        if (jump and grounded_before) self.velocity.y = 10.5;
        self.velocity.y -= dt * jump_gravity;
        self.eye = self.eye.add(self.velocity.mul(dt));
        self.eye.x = m.clamp(self.eye.x, -width + 0.55, width - 0.55);
        self.eye.z = m.clamp(self.eye.z, front_limit, back_limit);
        const low = eye_height + floor(self.eye.x);
        if (self.eye.y <= low or (grounded_before and !jump)) {
            self.eye.y = low;
            self.velocity.y = 0;
            self.stride += @sqrt(self.velocity.length2()) * dt * 1.65;
        }
    }
};
