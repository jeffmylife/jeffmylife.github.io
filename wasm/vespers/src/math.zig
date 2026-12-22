// 76 simulation units to the metre. +Y is down in the mechanics, and the
// renderer reverses it on import. The circular arena is the XZ plane.
pub const dt: f32 = 1.0 / 120.0;
pub const radius: f32 = 938;
pub const pi: f32 = 3.14159265;
pub const up = Vec{ .y = -1 };
pub const down = Vec{ .y = 1 };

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
    pub inline fn length(a: Vec) f32 {
        return @sqrt(a.dot(a));
    }
    pub inline fn unit(a: Vec) Vec {
        return a.mul(1 / @max(0.00001, a.length()));
    }
    pub inline fn flat(a: Vec) Vec {
        return v(a.x, 0, a.z);
    }
    pub inline fn at(a: Vec, y: f32) Vec {
        return v(a.x, y, a.z);
    }
    pub inline fn right(a: Vec) Vec {
        return v(-a.z, 0, a.x);
    }
    pub inline fn yaw(a: Vec, angle: f32) Vec {
        return a.mul(@cos(angle)).add(a.right().mul(@sin(angle)));
    }
    pub inline fn limited(a: Vec, limit: f32) Vec {
        const l2 = a.dot(a);
        return if (l2 > limit * limit) a.mul(limit / @sqrt(l2)) else a;
    }
    pub inline fn inside(a: Vec, limit: f32) Vec {
        return a.flat().limited(limit).at(a.y);
    }
    pub inline fn lerp(a: Vec, b: Vec, t: f32) Vec {
        return a.add(b.sub(a).mul(t));
    }
    pub inline fn planar(a: Vec, b: Vec) f32 {
        return a.sub(b).flat().length();
    }
    pub inline fn local(a: Vec, forward: Vec, x: f32, y: f32, z: f32) Vec {
        return a.add(forward.right().mul(x)).add(forward.mul(z)).add(down.mul(y));
    }
    pub fn turn(a: Vec, target: Vec, radians: f32) Vec {
        if (target.dot(target) < 0.01) return a;
        const b = target.flat().unit();
        const cos = a.dot(b);
        if (cos >= @cos(radians)) return b;
        return a.yaw(sign(a.right().dot(b)) * radians).unit();
    }
};
pub inline fn v(x: f32, y: f32, z: f32) Vec {
    return .{ .x = x, .y = y, .z = z };
}
pub inline fn axis(pitch: f32, face: Vec) Vec {
    return face.mul(@cos(pitch)).at(@sin(pitch));
}
pub inline fn num(n: anytype) f32 {
    return @floatFromInt(n);
}
pub inline fn tag(n: anytype) f32 {
    return num(@intFromEnum(n));
}
pub inline fn clamp(n: f32, lo: f32, hi: f32) f32 {
    return @max(lo, @min(hi, n));
}
pub inline fn sat(n: f32) f32 {
    return clamp(n, 0, 1);
}
pub inline fn mix(a: f32, b: f32, t: f32) f32 {
    return a + (b - a) * t;
}
pub inline fn ease(t: f32) f32 {
    const x = sat(t);
    return x * x * (3 - 2 * x);
}
pub inline fn toward(x: f32, target: f32, step: f32) f32 {
    return x + clamp(target - x, -step, step);
}
pub inline fn sign(x: f32) f32 {
    return if (x >= 0) 1 else -1;
}
pub inline fn project(p: Vec, a: Vec, b: Vec) f32 {
    const ab = b.sub(a);
    return sat(p.sub(a).dot(ab) / @max(0.001, ab.dot(ab)));
}
pub inline fn distance(p: Vec, a: Vec, b: Vec) f32 {
    return p.sub(a.lerp(b, project(p, a, b))).length();
}
pub const Random = struct {
    seed: u32 = 1,
    pub fn next(self: *Random) f32 {
        self.seed ^= self.seed << 13;
        self.seed ^= self.seed >> 17;
        self.seed ^= self.seed << 5;
        return num(self.seed >> 8) / 16777216;
    }
    pub fn signed(self: *Random) f32 {
        return self.next() * 2 - 1;
    }
};
