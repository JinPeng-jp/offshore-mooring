"""Geometric baseline planning and an explicitly simplified history-aware tether."""
import heapq
import math
from .geometry import collision, length


def plan_path(scene, start, goal, radius=.7, grid=3.):
    """Bounded 26-neighbour 3-D A*. Not a tether-aware optimal planner."""
    start, goal = tuple(start), tuple(goal)
    if collision(scene, start, start, radius) or collision(scene, goal, goal, radius):
        raise ValueError('起点或目标与障碍物／海底相交')
    if not collision(scene, start, goal, radius):
        return [start, goal]
    def point(key):
        return tuple(v * grid for v in key)
    origin = tuple(round(v / grid) for v in start)
    directions = [(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if (x, y, z) != (0, 0, 0)]
    connectors = [tuple(a + b for a, b in zip(origin, d)) for d in [(0, 0, 0), *directions]]
    costs, parents, queue, free = {}, {}, [], {}
    for k in connectors:
        p = point(k)
        if not collision(scene, start, p, radius):
            costs[k], parents[k] = math.dist(start, p), None
            heapq.heappush(queue, (costs[k] + math.dist(p, goal), k))
    visited = 0
    while queue:
        score, k = heapq.heappop(queue)
        p = point(k)
        if score > costs[k] + math.dist(p, goal) + 1e-8:
            continue
        visited += 1
        if visited > 18000:
            break
        if math.dist(p, goal) < grid * 2.5 and not collision(scene, p, goal, radius):
            path = [goal, p]
            while parents[k] is not None:
                k = parents[k]
                path.append(point(k))
            path.append(start)
            path.reverse()
            smoothed = [path[0]]
            i = 0
            while i < len(path) - 1:
                j = len(path) - 1
                while j > i + 1 and collision(scene, path[i], path[j], radius):
                    j -= 1
                smoothed.append(path[j])
                i = j
            return smoothed
        for d in directions:
            nxt = tuple(a + b for a, b in zip(k, d))
            q = point(nxt)
            if nxt not in free:
                free[nxt] = collision(scene, q, q, radius) is None
            if not free[nxt] or collision(scene, p, q, radius):
                continue
            new = costs[k] + math.dist(p, q)
            if new < costs.get(nxt, math.inf):
                costs[nxt], parents[nxt] = new, k
                heapq.heappush(queue, (new + math.dist(q, goal), nxt))
    raise ValueError('基础规划器未在搜索预算内找到可行路径')


def advance_tether(scene, old, endpoint, max_length, clearance=.12):
    """History polyline with conservative local contraction.

    Each new ROV position extends the cable path. A corner can be removed only
    when a sampled swept triangle is clear. This helps retain obstacle-side
    history; it is NOT a mechanics/contact/topology proof. No tension or sag.
    Returns a new candidate; callers commit only when feasible.
    """
    points = [tuple(p) for p in old]
    endpoint = tuple(endpoint)
    if math.dist(points[-1], endpoint) > 1e-8:
        hit = collision(scene, points[-1], endpoint, clearance)
        if hit:
            return points, f'系缆碰撞：{hit}'
        points.append(endpoint)
    # Local triangle sweep avoids teleporting a loop through a pile simply
    # because its final shortcut happens to be obstacle-free.
    i = len(points) - 3
    while i >= 0:
        a, b, c = points[i:i + 3]
        clear = collision(scene, a, c, clearance) is None
        if clear:
            steps = max(2, math.ceil(math.dist(b, c) / .2))
            for j in range(1, steps):
                q = tuple(b[k] + (c[k] - b[k]) * j / steps for k in range(3))
                if collision(scene, a, q, clearance):
                    clear = False
                    break
        if clear:
            points.pop(i + 1)
        i -= 1
    if length(points) > max_length + 1e-6:
        return points, '所需缆长超过可用缆长'
    return points, None
