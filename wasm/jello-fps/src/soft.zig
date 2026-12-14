// Position-based dynamics. Equal-mass nodes fill the volume, including
// 27 internal nodes. Only the outer shell is needed for the volume integral.
const m = @import("math.zig");
const arena = @import("arena.zig");
const Vec = m.Vec;
const v = m.v;
const num = m.num;

pub const dt: f32 = 1.0 / 120.0;
pub const side = 5;
pub const count = side * side * side;
const edge_count = 3 * side * side * (side - 1) + 6 * side * (side - 1) * (side - 1) + 3 * side * side * (side - 2);
pub const constraints = edge_count + 1;
pub const Face = [3]u8;
const Link = struct { a: u8, b: u8, rest: f32, stiffness: f32 };
var links: [edge_count]Link = undefined;
pub var rest: [count]Vec = undefined;
pub var faces: [12 * (side - 1) * (side - 1)]Face = undefined;
var rest_volume: f32 = 0;

pub fn index(x: usize, y: usize, z: usize) u8 {
    return @intCast(x + side * (y + side * z));
}

// Consistent outward winding on all six faces, shared by hit testing and rendering.
pub fn surface(face: usize, i: usize, j: usize, last: usize) [3]usize {
    return switch (face) {
        0 => .{ last, i, j },
        1 => .{ 0, j, i },
        2 => .{ j, last, i },
        3 => .{ i, 0, j },
        4 => .{ i, j, last },
        else => .{ j, i, 0 },
    };
}
fn corner(f: usize, i: usize, j: usize) u8 {
    const c = surface(f, i, j, side - 1);
    return index(c[0], c[1], c[2]);
}

fn rounded(axis: usize) f32 {
    return num(axis) * (2 / num(side - 1)) - 1;
}
fn link(k: *usize, a: u8, b: u8, stiffness: f32) void {
    links[k.*] = .{ .a = a, .b = b, .rest = @sqrt(rest[b].sub(rest[a]).length2()), .stiffness = stiffness };
    k.* += 1;
}

pub fn init() void {
    for (&rest, 0..) |*p, i| {
        const q = v(rounded(i % side), rounded(i / side % side), rounded(i / (side * side)));
        // Compress the corners onto a fourth-order superellipsoid.
        const s = v(q.x * q.x, q.y * q.y, q.z * q.z);
        const scale = @max(@abs(q.x), @abs(q.y), @abs(q.z)) / @sqrt(@sqrt(@max(1e-8, s.length2())));
        p.* = q.mul(scale);
    }
    var k: usize = 0;
    const stride = [_]u8{ 1, side, side * side };
    for (0..count) |i| {
        const a: u8 = @intCast(i);
        const coord = [3]usize{ i % side, i / side % side, i / (side * side) };
        for (stride, 0..) |d, axis| {
            if (coord[axis] + 1 >= side) continue;
            link(&k, a, a + d, 0.125); // stretch
            if (coord[axis] + 2 < side) link(&k, a, a + 2 * d, 0.023); // bend
            for (axis + 1..3) |b| {
                if (coord[b] + 1 >= side) continue;
                const e = stride[b];
                link(&k, a, a + d + e, 0.042); // both shear diagonals
                link(&k, a + d, a + e, 0.042);
            }
        }
    }
    k = 0;
    for (0..6) |f| {
        for (0..side - 1) |i| {
            for (0..side - 1) |j| {
                const a = corner(f, i, j);
                const b = corner(f, i + 1, j);
                const c = corner(f, i + 1, j + 1);
                const d = corner(f, i, j + 1);
                faces[k] = .{ a, b, c };
                faces[k + 1] = .{ a, c, d };
                k += 2;
            }
        }
    }
    rest_volume = volume6(&rest, .{}, null);
}

// Six times the signed volume. For a closed surface, the derivative at a
// node is the sum of its incident (unnormalized) face normals.
fn volume6(p: *const [count]Vec, origin: Vec, gradient: ?*[count]Vec) f32 {
    var sum: f32 = 0;
    if (gradient) |g| @memset(g, .{});
    for (faces) |f| {
        const a = p[f[0]];
        const n = p[f[1]].sub(a).cross(p[f[2]].sub(a));
        sum += a.sub(origin).dot(n);
        if (gradient) |g| {
            inline for (0..3) |j| g[f[j]] = g[f[j]].add(n);
        }
    }
    return sum;
}

pub const Body = struct {
    p: [count]Vec,
    velocity: [count]Vec,
    center: Vec,
    speed: Vec,
    radius: f32,
    volume: f32,
    contact: u8 = 0,

    pub fn create(self: *Body, pos: Vec, vel: Vec, r: f32, yaw: f32, pitch: f32) void {
        self.center = pos;
        self.speed = vel;
        self.radius = r;
        self.volume = rest_volume * r * r * r;
        self.contact = 0;
        for (&self.p, &self.velocity, rest) |*p, *s, q| {
            p.* = pos.add(q.mul(r).rotate(yaw, pitch));
            s.* = vel;
        }
    }

    pub fn volumeRatio(self: *const Body) f32 {
        return volume6(&self.p, self.center, null) / self.volume;
    }

    // A local impact changes nodal velocities, not the rendered silhouette.
    // It travels through the lattice on subsequent solver iterations.
    pub fn punch(self: *Body, at: Vec, impulse: Vec) void {
        const force = impulse.limited(31);
        const inv = 1 / (self.radius * self.radius);
        for (&self.velocity, self.p) |*s, p| {
            const w = @max(0, 1 - p.sub(at).length2() * inv);
            s.* = s.add(force.mul(0.038 + w * w)).limited(36);
        }
    }

    fn solve(self: *Body) void {
        for (&links) |*l| {
            const a = &self.p[l.a];
            const b = &self.p[l.b];
            const d = b.sub(a.*);
            const t = 0.5 * l.stiffness * (1 - l.rest * self.radius / @sqrt(@max(1e-10, d.length2())));
            const correction = d.mul(t);
            a.* = a.add(correction);
            b.* = b.sub(correction);
        }
        var gradient: [count]Vec = undefined;
        const error6 = volume6(&self.p, self.center, &gradient) - self.volume;
        var denom: f32 = 0;
        for (&gradient) |*g| denom += g.length2();
        const lambda = -0.74 * error6 / @max(0.001, denom);
        for (&self.p, &gradient) |*p, *g| {
            p.* = p.add(g.mul(lambda));
            arena.confine(p);
        }
    }

    pub fn integrate(self: *Body, acceleration: Vec, bounce: f32) void {
        const old = self.p;
        const delta = acceleration.mul(dt);
        var floor = false;
        for (&self.p, &self.velocity) |*p, *s| {
            const vel = s.add(delta);
            p.* = p.add(vel.mul(dt));
            if (p.y <= arena.floor(p.x)) floor = true;
        }
        self.solve();
        self.solve();
        var mean: Vec = .{};
        var speed: Vec = .{};
        for (&self.p, &self.velocity, &old) |*p, *s, *prev| {
            // Damp internal vibration without bleeding off translation.
            var vel = p.sub(prev.*).mul(1 / dt);
            // Restore only the incoming normal component at a side contact.
            if (@abs(p.x) >= arena.width and p.x * s.x > 0) vel.x = -s.x * 0.57;
            if ((p.z <= arena.intake and s.z < 0) or (p.z >= arena.back and s.z > 0)) vel.z = -s.z * 0.57;
            s.* = vel.add(self.speed.sub(vel).mul(0.012)).limited(36);
            mean = mean.add(p.*);
            speed = speed.add(s.*);
        }
        self.center = mean.mul(1 / num(count));
        self.speed = speed.mul(1 / num(count));

        // A short contact phase lets the body squash. The floor then pushes
        // up through the lower nodes, stretching the top on take-off.
        if (floor and self.contact == 0 and self.speed.y < 0.1) self.contact = 9;
        if (self.contact > 0) {
            self.contact -= 1;
            if (self.contact == 0 and bounce > 0) {
                const lift = @max(0, bounce - self.speed.y);
                for (&self.velocity, self.p) |*s, p| {
                    s.y += lift * (1 + m.clamp((self.center.y - p.y) / self.radius, -1, 1) * 0.7);
                }
            }
        }
    }
};
