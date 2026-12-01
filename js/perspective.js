(() => {
  'use strict';
  const GRID_SIZE = 16;
  const MAX_OUTPUT_PIXELS = 20_000_000;
  const TRIANGLE_OVERLAP = 0.75;

  function distance(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  function isValidQuad(points) {
    if (!Array.isArray(points) || points.length !== 4 ||
      points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
        point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1)) return false;
    const turns = points.map((point, index) => {
      const next = points[(index + 1) % 4];
      const after = points[(index + 2) % 4];
      return (next.x - point.x) * (after.y - next.y) - (next.y - point.y) * (after.x - next.x);
    });
    return turns.every((turn) => turn > 1e-6) || turns.every((turn) => turn < -1e-6);
  }

  function solveHomography(points) {
    const square = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    const matrix = [];
    square.forEach(({ x: u, y: v }, index) => {
      const { x, y } = points[index];
      matrix.push([u, v, 1, 0, 0, 0, -x * u, -x * v, x]);
      matrix.push([0, 0, 0, u, v, 1, -y * u, -y * v, y]);
    });

    for (let column = 0; column < 8; column++) {
      let pivot = column;
      for (let row = column + 1; row < 8; row++) {
        if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) pivot = row;
      }
      if (Math.abs(matrix[pivot][column]) < 1e-9) throw new Error('These crop corners do not form a usable perspective shape.');
      [matrix[column], matrix[pivot]] = [matrix[pivot], matrix[column]];
      const divisor = matrix[column][column];
      for (let cell = column; cell <= 8; cell++) matrix[column][cell] /= divisor;
      for (let row = 0; row < 8; row++) {
        if (row === column) continue;
        const factor = matrix[row][column];
        for (let cell = column; cell <= 8; cell++) matrix[row][cell] -= factor * matrix[column][cell];
      }
    }
    return matrix.map((row) => row[8]);
  }

  function mapPoint(coefficients, u, v) {
    const [a, b, c, d, e, f, g, h] = coefficients;
    const denominator = g * u + h * v + 1;
    if (Math.abs(denominator) < 1e-9) throw new Error('Perspective crop is too extreme.');
    return { x: (a * u + b * v + c) / denominator, y: (d * u + e * v + f) / denominator };
  }

  function drawTriangle(context, source, sourcePoints, targetPoints) {
    const [p1, p2, p3] = sourcePoints;
    const determinant = p1.x * (p2.y - p3.y) + p2.x * (p3.y - p1.y) + p3.x * (p1.y - p2.y);
    if (Math.abs(determinant) < 1e-9) return;

    const center = targetPoints.reduce((sum, point) => ({ x: sum.x + point.x / 3, y: sum.y + point.y / 3 }), { x: 0, y: 0 });
    const expandedTargets = targetPoints.map((point) => {
      const dx = point.x - center.x, dy = point.y - center.y;
      const length = Math.hypot(dx, dy) || 1;
      return {
        x: point.x + dx / length * TRIANGLE_OVERLAP,
        y: point.y + dy / length * TRIANGLE_OVERLAP,
      };
    });
    const [target1, target2, target3] = targetPoints;
    const [clip1, clip2, clip3] = expandedTargets;
    const adjusted = ([
      (target1.x * (p2.y - p3.y) + target2.x * (p3.y - p1.y) + target3.x * (p1.y - p2.y)) / determinant,
      (target1.y * (p2.y - p3.y) + target2.y * (p3.y - p1.y) + target3.y * (p1.y - p2.y)) / determinant,
      (target1.x * (p3.x - p2.x) + target2.x * (p1.x - p3.x) + target3.x * (p2.x - p1.x)) / determinant,
      (target1.y * (p3.x - p2.x) + target2.y * (p1.x - p3.x) + target3.y * (p2.x - p1.x)) / determinant,
      (target1.x * (p2.x * p3.y - p3.x * p2.y) +
        target2.x * (p3.x * p1.y - p1.x * p3.y) +
        target3.x * (p1.x * p2.y - p2.x * p1.y)) / determinant,
      (target1.y * (p2.x * p3.y - p3.x * p2.y) +
        target2.y * (p3.x * p1.y - p1.x * p3.y) +
        target3.y * (p1.x * p2.y - p2.x * p1.y)) / determinant,
    ]);

    context.save();
    context.beginPath();
    context.moveTo(clip1.x, clip1.y);
    context.lineTo(clip2.x, clip2.y);
    context.lineTo(clip3.x, clip3.y);
    context.closePath();
    context.clip();
    context.setTransform(...adjusted);
    context.drawImage(source, 0, 0);
    context.restore();
  }

  function warp(source, normalizedPoints) {
    if (!isValidQuad(normalizedPoints)) throw new Error('Adjust all four crop corners so they remain inside the image.');
    const points = normalizedPoints.map((point) => ({ x: point.x * source.width, y: point.y * source.height }));
    const width = Math.max(1, Math.round((distance(points[0], points[1]) + distance(points[3], points[2])) / 2));
    const height = Math.max(1, Math.round((distance(points[0], points[3]) + distance(points[1], points[2])) / 2));
    if (width * height > MAX_OUTPUT_PIXELS) throw new Error('Perspective crop exceeds the 20 megapixel safety limit.');

    const output = document.createElement('canvas');
    output.width = width;
    output.height = height;
    const context = output.getContext('2d');
    if (!context) throw new Error('Canvas is not supported by this browser.');
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';

    const homography = solveHomography(points);
    const grid = [];
    for (let y = 0; y <= GRID_SIZE; y++) {
      const row = [];
      for (let x = 0; x <= GRID_SIZE; x++) {
        row.push(mapPoint(homography, x / GRID_SIZE, y / GRID_SIZE));
      }
      grid.push(row);
    }

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const topLeft = grid[y][x];
        const topRight = grid[y][x + 1];
        const bottomRight = grid[y + 1][x + 1];
        const bottomLeft = grid[y + 1][x];
        const x1 = x * width / GRID_SIZE;
        const x2 = (x + 1) * width / GRID_SIZE;
        const y1 = y * height / GRID_SIZE;
        const y2 = (y + 1) * height / GRID_SIZE;
        drawTriangle(context, source, [topLeft, topRight, bottomRight], [
          { x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 },
        ]);
        drawTriangle(context, source, [topLeft, bottomRight, bottomLeft], [
          { x: x1, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 },
        ]);
      }
    }
    return output;
  }

  window.MbiPerspective = { isValidQuad, warp };
})();
