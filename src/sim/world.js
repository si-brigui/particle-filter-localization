import { segment, rectangle, distanceToWalls } from "./geometry";

function build({ id, name, description, width, height, inner, blocks, route, start }) {
  const walls = [...rectangle(0, 0, width, height), ...inner];
  for (const b of blocks) walls.push(...rectangle(...b));
  return { id, name, description, width, height, walls, blocks, route, start };
}

export const WORLDS = [
  build({
    id: "apartment",
    name: "Apartment",
    description: "Rooms, doors and furniture make most places look different, so the particles quickly agree on one position.",
    width: 12,
    height: 8,
    inner: [
      segment(4, 0, 4, 3),
      segment(4, 4.2, 4, 8),
      segment(4, 5, 7.5, 5),
      segment(8.7, 5, 12, 5),
      segment(8, 0, 8, 2.2),
      segment(5.5, 1.2, 6.5, 2.4),
    ],
    blocks: [
      [1.2, 5.8, 2.6, 6.8],
      [9.5, 1, 10.6, 1.6],
      [10, 6.2, 11.2, 7.2],
    ],
    route: [
      [2, 2],
      [2, 4.5],
      [3.2, 3.6],
      [6, 3.6],
      [8.1, 4.2],
      [8.1, 6.5],
      [6, 6.6],
      [8.1, 4.1],
      [10.5, 3.5],
      [9, 2.8],
      [6.8, 3.2],
      [3.2, 3.6],
    ],
    start: { x: 2, y: 2, t: 0.4 },
  }),
  build({
    id: "symmetric",
    name: "Symmetric house",
    description: "Both halves look the same from the inside. Watch the filter keep two candidate positions, or pick the wrong half until the robot sees through the door.",
    width: 12,
    height: 8,
    inner: [segment(6, 0, 6, 3.4), segment(6, 4.6, 6, 8)],
    blocks: [
      [2.5, 3.5, 3.5, 4.5],
      [8.5, 3.5, 9.5, 4.5],
    ],
    route: [
      [1.5, 1.5],
      [4.5, 1.5],
      [4.5, 6.5],
      [1.5, 6.5],
    ],
    start: { x: 1.5, y: 1.5, t: 0 },
  }),
];

export function isFree(world, x, y, clearance = 0.2) {
  if (x < clearance || y < clearance || x > world.width - clearance || y > world.height - clearance) {
    return false;
  }
  for (const [x1, y1, x2, y2] of world.blocks) {
    if (x > x1 && x < x2 && y > y1 && y < y2) return false;
  }
  return distanceToWalls(world.walls, x, y) >= clearance;
}

export function randomFreePose(world, rand, clearance = 0.2) {
  for (let i = 0; i < 10000; i++) {
    const x = rand() * world.width;
    const y = rand() * world.height;
    if (isFree(world, x, y, clearance)) return { x, y, t: (rand() * 2 - 1) * Math.PI };
  }
  return { ...world.start };
}
