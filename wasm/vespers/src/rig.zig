const m = @import("math.zig");
const Vec = m.Vec;

// End effectors belong to the simulation. Build the joints from the feet,
// the rigid weapon grip and the torso, solving in the bend plane of each limb.
pub const Skeleton = extern struct {
    hip: Vec = .{},
    neck: Vec = .{},
    head: Vec = .{},
    right_foot: Vec = .{},
    right_knee: Vec = .{},
    left_foot: Vec = .{},
    left_knee: Vec = .{},
    right_elbow: Vec = .{},
    right_hand: Vec = .{},
    left_elbow: Vec = .{},
    left_hand: Vec = .{},
    grip: Vec = .{},
    tip: Vec = .{},
    face: Vec = .{},
    chest: Vec = .{},
    right_shoulder: Vec = .{},
    left_shoulder: Vec = .{},
    right_hip: Vec = .{},
    left_hip: Vec = .{},
    edge: Vec = .{},
    roll: f32 = 0,
    nod: f32 = 0,

    pub fn arms(s: *Skeleton, grip: Vec, dir: Vec, reach: f32, spacing: f32, giant: bool) void {
        const scale: f32 = if (giant) 2.46 else 1;
        s.right_shoulder = s.neck.local(s.chest, 17 * scale, 3 * scale, 0);
        s.left_shoulder = s.neck.local(s.chest, -17 * scale, 3 * scale, 0);
        // Simultaneously satisfy the reach of both arms while preserving
        // two rigid hand sockets. Project the grip, never stretch the hilt.
        const span = dir.mul(spacing);
        const right = s.right_shoulder.sub(span);
        const left = s.left_shoulder.add(span);
        const length = 52.94 * scale;
        s.grip = grip;
        inline for (0..2) |_| {
            s.grip = right.add(s.grip.sub(right).limited(length));
            s.grip = left.add(s.grip.sub(left).limited(length));
        }
        s.tip = s.grip.add(dir.mul(reach));
        s.right_hand = s.grip.add(span);
        s.left_hand = s.grip.sub(span);
        const pole = s.chest.mul(-0.6).add(m.down);
        s.right_elbow = bend(s.right_shoulder, s.right_hand, 26.5 * scale, pole.add(s.chest.right()));
        s.left_elbow = bend(s.left_shoulder, s.left_hand, 26.5 * scale, pole.sub(s.chest.right()));
    }

    pub fn legs(s: *Skeleton, feet: *Feet, pos: Vec, velocity: Vec, giant: bool, tuck: f32) void {
        const size: f32 = if (giant) 2.27 else 1;
        const side = s.face.right();
        const location = pos.flat();
        const air = m.sat(-pos.y / (46 * size));
        const speed = velocity.length();
        const f = s.face;
        const gait = m.sat(speed / (if (giant) @as(f32, 200) else 300));
        const stride: f32 = if (giant) 48 else 20;
        const stance = stride * (1 - 0.87 * gait);
        const a = location.local(f, (18 - 6 * gait) * size, 0, -stance * 0.79);
        const b = location.local(f, (-17 + 5 * gait) * size, 0, stance * 0.96);
        feet.landed = false;
        if (!feet.ready or pos.y < -1 or tuck > 0) {
            feet.* = .{ .ready = true, .a = a, .b = b };
        }
        // Plant one foot in world space. Move the opposite foot toward the
        // predicted landing point, anticipating half a stance of travel. The
        // prediction follows braking and lateral changes during the swing.
        if (feet.progress >= 1) {
            const da = a.planar(feet.a);
            const db = b.planar(feet.b);
            const threshold = if (speed > 5) 5 * size else stride * 0.65;
            if (@max(da, db) > threshold) {
                feet.progress = 0;
                feet.moving_right = if (gait > 0.48 or @abs(da - db) < 4 * size) !feet.moving_right else da > db;
                feet.start = if (feet.moving_right) feet.a else feet.b;
                feet.period = if (giant) m.mix(0.413, 0.322, gait) else m.mix(0.263, 0.174, gait);
                feet.lift = size * (6.8 + gait * 11.3);
            }
        }
        if (feet.progress < 1) {
            feet.progress = @min(1, feet.progress + m.dt / feet.period);
            const planted = if (feet.moving_right) a else b;
            const extra = velocity.mul((1.48 - feet.progress) * feet.period).limited(82 * size);
            const goal = planted.add(extra);
            if (feet.progress <= 1.01 * m.dt / feet.period) feet.end = goal;
            feet.end = feet.end.add(goal.sub(feet.end).limited(size * 3.5));
            const next = feet.start.lerp(feet.end, m.ease(feet.progress));
            if (feet.moving_right) feet.a = next else feet.b = next;
            feet.landed = feet.progress >= 1 and pos.y == 0;
        }
        const lift = @sin(feet.progress * m.pi) * feet.lift * (1.26 - feet.progress * 0.52);
        const sy = pos.y - 8 * size;
        s.right_foot = location.add(feet.a.sub(location).limited(39 * size)).local(f, 0, sy - (if (feet.moving_right) lift else 0) - size * (air * 12 + tuck * 21), -7 * size * air);
        s.left_foot = location.add(feet.b.sub(location).limited(39 * size)).local(f, 0, sy - (if (!feet.moving_right) lift else 0) - size * (air * 28 + tuck * 28), -12 * size * air);
        s.right_hip = s.hip.add(side.mul(11 * size));
        s.left_hip = s.hip.sub(side.mul(11 * size));
        s.right_knee = bend(s.right_hip, s.right_foot, size * 34.9, f.add(side.mul(0.32)));
        s.left_knee = bend(s.left_hip, s.left_foot, size * 34.9, f.sub(side.mul(0.32)));
    }
};

pub const Feet = struct {
    ready: bool = false,
    a: Vec = .{},
    b: Vec = .{},
    moving_right: bool = false,
    progress: f32 = 1,
    period: f32 = 0.23,
    lift: f32 = 0,
    landed: bool = false,
    start: Vec = .{},
    end: Vec = .{},
};

fn bend(root: Vec, end: Vec, len: f32, pole: Vec) Vec {
    const d = end.sub(root);
    const axis = d.unit();
    const h = @sqrt(@max(0.001, len * len - d.dot(d) * 0.25));
    return root.lerp(end, 0.5).add(pole.sub(axis.mul(axis.dot(pole))).unit().mul(h));
}
