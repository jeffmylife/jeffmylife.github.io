const m = @import("math.zig");
const soft = @import("soft.zig");
const mesh = @import("mesh.zig");
const gallery = @import("gallery.zig");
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

    // Use the same quads as the renderer for the deck, rails and gantry.
    // A miss through the open roof leaves no sparks hanging in the air.
    pub fn deck(self: *Ray) bool {
        const initial = self.distance;
        var i: usize = 0;
        while (i < gallery.deck_vertices) : (i += 4) {
            const q = gallery.stream.vertices[i..][0..4];
            self.triangle(q[0].p, q[1].p, q[2].p);
            self.triangle(q[2].p, q[3].p, q[0].p);
        }
        return self.distance < initial;
    }

    pub fn intersect(self: *Ray, body: *const soft.Body, sealed: bool) bool {
        const initial = self.distance;
        const diff = body.center.sub(self.origin);
        const along = m.clamp(diff.dot(self.direction), 0, initial);
        // Cheap conservative broad phase before tessellating candidates.
        if (diff.sub(self.direction.mul(along)).length2() > 4 * body.radius * body.radius) return false;
        if (sealed) {
            var points: [mesh.prism_vertices.len]Vec = undefined;
            for (&points, mesh.prism_vertices) |*p, q| p.* = body.center.add(q.mul(body.radius));
            for (mesh.prism_faces) |face| self.triangle(points[face[0]], points[face[1]], points[face[2]]);
        } else {
            var points: [mesh.vertex_count]Vec = undefined;
            mesh.sample(body, &points);
            for (mesh.faces) |face| self.triangle(points[face[0]], points[face[1]], points[face[2]]);
        }
        return self.distance < initial;
    }
};
