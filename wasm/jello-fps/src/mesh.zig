// Fixed-size interleaved vertex and u16 index streams. Geometry is in world
// space except for the first-person instrument, which uses camera space.
const m = @import("math.zig");
const soft = @import("soft.zig");
const Vec = m.Vec;
const v = m.v;
const num = m.num;

pub const Vertex = extern struct {
    p: Vec,
    n: Vec,
    material: f32,
    data: Vec,
};

pub const Stream = struct {
    vertices: []Vertex,
    indices: []u16,
    n: u16 = 0,
    end: usize = 0,

    pub fn reset(s: *Stream) void {
        s.n = 0;
        s.end = 0;
    }
    pub fn put(s: *Stream, p: Vec, n: Vec, material: f32, data: Vec) void {
        s.vertices[s.n] = .{ .p = p, .n = n, .material = material, .data = data };
        s.n += 1;
    }
    pub fn triangle(s: *Stream, a: u16, b: u16, c: u16) void {
        s.indices[s.end..][0..3].* = .{ a, b, c };
        s.end += 3;
    }
    pub fn quad(s: *Stream, a: Vec, b: Vec, c: Vec, d: Vec, material: f32, shade: f32) void {
        const i = s.n;
        const n = b.sub(a).cross(d.sub(a)).unit();
        s.put(a, n, material, v(0, 0, shade));
        s.put(b, n, material, v(1, 0, shade));
        s.put(c, n, material, v(1, 1, shade));
        s.put(d, n, material, v(0, 1, shade));
        s.triangle(i, i + 1, i + 2);
        s.triangle(i + 2, i + 3, i);
    }
};

// Precompute sparse separable cubic stencils once. All six patches share
// their edge and corner vertices, so the normals stay smooth across seams.
const last = 2 * (soft.side - 1);
pub const vertex_count = 6 * last * last + 2;
pub const Face = [3]u16;
pub var faces: [12 * last * last]Face = undefined;
const Stencil = struct {
    nodes: [16]u8 = undefined,
    weights: [16]f32 = undefined,
    n: u8 = 0,
    local: Vec = .{},
};
var stencils: [vertex_count]Stencil = undefined;
const Axis = struct {
    base: usize,
    n: usize,
    w: [4]f32,
    fn create(i: usize) Axis {
        if (i % 2 == 0) return .{ .base = i / 2, .n = 1, .w = .{ 1, 0, 0, 0 } };
        if (i == 1) return .{ .base = 0, .n = 3, .w = .{ 0.375, 0.75, -0.125, 0 } };
        if (i == last - 1) return .{ .base = soft.side - 3, .n = 3, .w = .{ -0.125, 0.75, 0.375, 0 } };
        return .{ .base = i / 2 - 1, .n = 4, .w = .{ -0.0625, 0.5625, 0.5625, -0.0625 } };
    }
};

fn setStencil(s: *Stencil, c: [3]usize) void {
    const x = Axis.create(c[0]);
    const y = Axis.create(c[1]);
    const z = Axis.create(c[2]);
    s.* = .{};
    for (0..z.n) |k| {
        for (0..y.n) |j| {
            for (0..x.n) |i| {
                const idx = soft.index(x.base + i, y.base + j, z.base + k);
                const w = x.w[i] * y.w[j] * z.w[k];
                s.nodes[s.n] = idx;
                s.weights[s.n] = w;
                s.local = s.local.add(soft.rest[idx].mul(w));
                s.n += 1;
            }
        }
    }
}

pub fn init() void {
    const size = last + 1;
    var map = [_]u16{0} ** (size * size * size);
    var cursor: u16 = 0;
    var k: usize = 0;
    for (0..6) |f| {
        var patch: [size][size]u16 = undefined;
        for (0..size) |i| {
            for (0..size) |j| {
                const c = soft.surface(f, i, j, last);
                const slot = &map[c[0] + size * (c[1] + size * c[2])];
                if (slot.* == 0) {
                    setStencil(&stencils[cursor], c);
                    cursor += 1;
                    slot.* = cursor;
                }
                patch[i][j] = slot.* - 1;
                if (i == 0 or j == 0) continue;
                const a = patch[i - 1][j - 1];
                const b = patch[i][j - 1];
                const d = patch[i - 1][j];
                const e = patch[i][j];
                faces[k] = .{ a, b, e };
                faces[k + 1] = .{ a, e, d };
                k += 2;
            }
        }
    }
    initPrism();
}

pub fn sample(body: *const soft.Body, points: *[vertex_count]Vec) void {
    for (&stencils, points) |*s, *p| {
        var pos: Vec = .{};
        for (0..s.n) |j| pos = pos.add(body.p[s.nodes[j]].mul(s.weights[j]));
        p.* = pos;
    }
}

// Ones digit selects the liquid. Fractional part carries impact brightness.
pub fn liquid(s: *Stream, body: *const soft.Body, color: f32, flash: f32) void {
    var points: [vertex_count]Vec = undefined;
    sample(body, &points);
    const base = s.n;
    for (&points, &stencils) |*p, *st| s.put(p.*, .{}, color + flash * 0.75, st.local);
    const verts = s.vertices[base..][0..vertex_count];
    for (&faces) |*f| {
        const a = &verts[f[0]];
        const b = &verts[f[1]];
        const c = &verts[f[2]];
        const n = b.p.sub(a.p).cross(c.p.sub(a.p));
        a.n = a.n.add(n);
        b.n = b.n.add(n);
        c.n = c.n.add(n);
        s.triangle(base + f[0], base + f[1], base + f[2]);
    }
    for (verts) |*vert| vert.n = vert.n.unit();
}

pub var prism_faces: [32]Face = undefined;
pub var prism_vertices: [18]Vec = undefined;
fn initPrism() void {
    for (0..8) |i| {
        const a = num(i) * 0.7853982 + 0.23;
        const t: u16 = @intCast(i);
        const j: u16 = @intCast((i + 1) % 8);
        prism_vertices[i] = v(@cos(a), 0.43, @sin(a)).mul(1.08);
        prism_vertices[i + 8] = v(@cos(a + 0.24), -0.43, @sin(a + 0.24)).mul(1.08);
        prism_faces[4 * i] = .{ 16, j, t };
        prism_faces[4 * i + 1] = .{ 17, t + 8, j + 8 };
        prism_faces[4 * i + 2] = .{ t, j, t + 8 };
        prism_faces[4 * i + 3] = .{ j, j + 8, t + 8 };
    }
    prism_vertices[16] = v(0, 1.36, 0);
    prism_vertices[17] = v(0, -1.36, 0);
}

pub fn prism(s: *Stream, body: *const soft.Body, flash: f32) void {
    const barycentric = [_]Vec{ v(1, 0, 0), v(0, 1, 0), v(0, 0, 1) };
    for (prism_faces) |face| {
        const a = prism_vertices[face[0]];
        const n = prism_vertices[face[1]].sub(a).cross(prism_vertices[face[2]].sub(a)).unit();
        s.triangle(s.n, s.n + 1, s.n + 2);
        inline for (face, 0..) |i, j| {
            const q = prism_vertices[i];
            s.put(body.center.add(q.mul(body.radius)), n, 4 + flash * 0.75, barycentric[j]);
        }
    }
}
