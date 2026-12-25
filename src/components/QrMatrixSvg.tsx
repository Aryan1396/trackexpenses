import React, { useMemo } from 'react';
import Svg, { Rect } from 'react-native-svg';

interface QrMatrixSvgProps {
  value: string;
  size?: number;
  fgColor?: string;
  bgColor?: string;
}

/**
 * Deterministic high-contrast 21x21 QR-style matrix with standard 7x7 finder
 * patterns and quiet zone, seeded by the exact payload string.
 */
export function QrMatrixSvg({
  value,
  size = 128,
  fgColor = '#181411',
  bgColor = '#FFFFFF',
}: QrMatrixSvgProps) {
  const modules = useMemo(() => {
    const dim = 21;
    const grid: boolean[][] = Array.from({ length: dim }, () =>
      Array.from({ length: dim }, () => false)
    );

    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = isBorder || isCenter;
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, dim - 7);
    drawFinder(dim - 7, 0);

    // Timing patterns
    for (let i = 8; i < dim - 8; i++) {
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }

    // Deterministic data fill from payload hash
    let h = 2166136261;
    for (let i = 0; i < value.length; i++) {
      h ^= value.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }

    const inFinderZone = (r: number, c: number) =>
      (r < 8 && c < 8) || (r < 8 && c >= dim - 8) || (r >= dim - 8 && c < 8);

    for (let r = 0; r < dim; r++) {
      for (let c = 0; c < dim; c++) {
        if (inFinderZone(r, c) || r === 6 || c === 6) continue;
        h ^= (r * 31 + c * 17) & 0xff;
        h = Math.imul(h, 16777619);
        grid[r][c] = (h >>> 31) === 1 || ((h >> 16) & 1) === 1;
      }
    }
    return grid;
  }, [value]);

  const dim = 21;
  const quiet = 2;
  const totalCells = dim + quiet * 2;
  const cell = size / totalCells;

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Rect x={0} y={0} width={size} height={size} fill={bgColor} rx={8} />
      {modules.map((row, r) =>
        row.map((on, c) =>
          on ? (
            <Rect
              key={`${r}-${c}`}
              x={(c + quiet) * cell}
              y={(r + quiet) * cell}
              width={cell + 0.2}
              height={cell + 0.2}
              fill={fgColor}
            />
          ) : null
        )
      )}
    </Svg>
  );
}
