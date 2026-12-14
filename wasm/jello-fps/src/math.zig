// Right-handed world, +Y up. A camera looking straight ahead faces -Z.
pub const Vec = extern struct {
    x: f32 = 0,
    y: f32 = 0,
    z: f32 = 0,

    pub inline fn add(a: Vec, b: Vec) Vec {
        return v(a.x + b.x, a.y + b.y, a.z + b.z);
    }
    pub inline fn sub(a: Vec, b: Vec) Vec {
        return v(a.x - b.x, a.y - b.y, a.z - b.z);
    }
    pub inline fn mul(a: Vec, k: f32) Vec {
        return v(a.x * k, a.y * k, a.z * k);
    }
    pub inline fn dot(a: Vec, b: Vec) f32 {
        return a.x * b.x + a.y * b.y + a.z * b.z;
    }
    pub inline fn cross(a: Vec, b: Vec) Vec {
        return v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
    }
    pub inline fn length2(a: Vec) f32 {
        return a.dot(a);
    }
    pub inline fn unit(a: Vec) Vec {
        return a.mul(1 / @sqrt(@max(1e-14, a.length2())));
    }
    pub inline fn limited(a: Vec, limit: f32) Vec {
        const l2 = a.length2();
        return if (l2 > limit * limit) a.mul(limit / @sqrt(l2)) else a;
    }
    pub fn rotate(a: Vec, yaw: f32, pitch: f32) Vec {
        const y = a.y * @cos(pitch) - a.z * @sin(pitch);
        const z = a.y * @sin(pitch) + a.z * @cos(pitch);
        return v(a.x * @cos(yaw) - z * @sin(yaw), y, a.x * @sin(yaw) + z * @cos(yaw));
    }
};

pub inline fn v(x: f32, y: f32, z: f32) Vec {
    return .{ .x = x, .y = y, .z = z };
}

pub inline fn num(i: usize) f32 {
    return @floatFromInt(i);
}

pub inline fn clamp(x: f32, lo: f32, hi: f32) f32 {
    return @max(lo, @min(hi, x));
}

pub const Rng = struct {
    seed: u32,
    pub fn random(self: *Rng) f32 {
        self.seed ^= self.seed << 13;
        self.seed ^= self.seed >> 17;
        self.seed ^= self.seed << 5;
        return num(self.seed >> 8) / 16777216;
    }
    pub fn signed(self: *Rng) f32 {
        return self.random() * 2 - 1;
    }
    pub fn direction(self: *Rng) Vec {
        return v(self.signed(), self.signed(), self.signed()).unit();
    }
};
