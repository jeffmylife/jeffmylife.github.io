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
pub const pillar_x = 3.9;
pub const pillar_half_x = 0.86;
pub const pillar_half_z = 1.16;
pub const pillar_height = 3.55;

pub inline fn pillarZ(x: f32) f32 {
    return if (x < 0) -3.7 else -6.1;
}

// A pair of banks slopes up to the dry catwalks. Player feet, lattice
// nodes, sparks, ground projections and the static mesh use this profile.
pub inline fn floor(x: f32) f32 {
    return m.clamp((@abs(x) - bank) * (raised / (ridge - bank)), 0, raised);
}

fn pillar(p: *Vec, padding: f32) void {
    if (p.y >= pillar_height) return;
    const dx = @abs(p.x) - pillar_x;
    const dz = p.z - pillarZ(p.x);
    const overlap_x = pillar_half_x + padding - @abs(dx);
    const overlap_z = pillar_half_z + padding - @abs(dz);
    if (overlap_x <= 0 or overlap_z <= 0) return;
    if (padding == 0 and pillar_height - p.y < @min(overlap_x, overlap_z)) {
        p.y = pillar_height;
    } else if (overlap_x < overlap_z) {
        p.x += @as(f32, if ((dx >= 0) == (p.x >= 0)) 1 else -1) * overlap_x;
    } else {
        p.z += @as(f32, if (dz >= 0) 1 else -1) * overlap_z;
    }
}

pub fn confine(p: *Vec) void {
    p.x = m.clamp(p.x, -width, width);
    p.y = m.clamp(p.y, floor(p.x), height);
    p.z = m.clamp(p.z, intake, back);
    pillar(p, 0);
}

pub const Player = struct {
    eye: Vec = v(0, eye_height, 7.6),
    velocity: Vec = .{},
    yaw: f32 = 0,
    pitch: f32 = -0.035,
    stride: f32 = 0,

    pub fn forward(self: *const Player) Vec {
        return v(0, 0, -1).rotate(self.yaw, self.pitch);
    }
    pub fn grounded(self: *const Player) bool {
        return self.eye.y <= eye_height + floor(self.eye.x) + 0.001;
    }
    // Forecast a jump at the current lateral position. Match the semi-implicit
    // integration closely enough to avoid a false all-clear on an early jump.
    pub fn feetAfter(self: *const Player, seconds: f32) f32 {
        const drop = 0.5 * jump_gravity * seconds * (seconds + 1.0 / 60.0);
        return @max(floor(self.eye.x), self.eye.y - eye_height + self.velocity.y * seconds - drop);
    }
    pub fn move(self: *Player, dt: f32, strafe: f32, ahead: f32, jump: bool) void {
        const grounded_before = self.grounded();
        const input = v(strafe, 0, -ahead).limited(1);
        const desired = input.rotate(self.yaw, 0).mul(7.8);
        const ease = @min(1, dt * 20);
        self.velocity.x += ease * (desired.x - self.velocity.x);
        self.velocity.z += ease * (desired.z - self.velocity.z);
        if (jump and grounded_before) self.velocity.y = 8.15;
        self.velocity.y -= dt * jump_gravity;
        self.eye = self.eye.add(self.velocity.mul(dt));
        // Leave a walkable apron behind the gate to catch late runners.
        self.eye.x = m.clamp(self.eye.x, -width + 0.55, width - 0.55);
        self.eye.z = m.clamp(self.eye.z, front_limit, back_limit);
        // Resolve horizontally against the pylons even at the jump apex.
        var feet = self.eye.sub(v(0, eye_height, 0));
        pillar(&feet, 0.34);
        self.eye.x = feet.x;
        self.eye.z = feet.z;
        const low = eye_height + floor(self.eye.x);
        if (self.eye.y <= low or (grounded_before and !jump)) {
            self.eye.y = low;
            self.velocity.y = 0;
            self.stride += @sqrt(self.velocity.length2()) * dt * 1.65;
        }
    }
};
