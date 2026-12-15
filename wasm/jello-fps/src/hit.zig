const m = @import("math.zig");
const soft = @import("soft.zig");
const mesh = @import("mesh.zig");
const Vec = m.Vec;

pub const Ray = struct {
    origin: Vec,
    direction: Vec,
    distance: f32,

    pub fn point(self: Ray) Vec {
        return self.origin.add(self.direction.mul(self.distance));
    }

    // Möller–Trumbore, two-sided so firing from within a gel still works.
    fn triangle(self: *Ray, a: Vec, b: Vec, c: Vec) void {
        const e = b.sub(a);
        const f = c.sub(a);
        const h = self.direction.cross(f);
        const d = e.dot(h);
        if (@abs(d) < 1e-8) return;
        const s = self.origin.sub(a);
        const u = s.dot(h) / d;
        if (u < 0 or u > 1) return;
        const q = s.cross(e);
        const w = self.direction.dot(q) / d;
        if (w < 0 or u + w > 1) return;
        const t = f.dot(q) / d;
        if (t > 0 and t < self.distance) self.distance = t;
    }

    pub fn intersect(self: *Ray, body: *const soft.Body) bool {
        const initial = self.distance;
        const diff = body.center.sub(self.origin);
        const along = m.clamp(diff.dot(self.direction), 0, initial);
        // Cheap conservative broad phase before tessellating candidates.
        if (diff.sub(self.direction.mul(along)).length2() > 4 * body.radius * body.radius) return false;
        var points: [mesh.vertex_count]Vec = undefined;
        mesh.sample(body, &points);
        for (mesh.faces) |face| self.triangle(points[face[0]], points[face[1]], points[face[2]]);
        return self.distance < initial;
    }
};
