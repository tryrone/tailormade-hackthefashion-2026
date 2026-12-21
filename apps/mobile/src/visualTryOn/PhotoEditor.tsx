import React, { useState } from 'react';
import { Image, View } from 'react-native';
import Svg, { Polygon, Rect, Circle } from 'react-native-svg';
import { Button, Txt } from '../ui';
import { emptyPhotoEdits, validEdits, type PhotoEdits, type PreparedPhoto } from './photo';

export function PhotoEditor({
  photo,
  value,
  onChange,
}: {
  photo: PreparedPhoto;
  value: PhotoEdits;
  onChange: (value: PhotoEdits) => void;
}) {
  const [history, setHistory] = useState<PhotoEdits[]>([]),
    [box, setBox] = useState({ width: 1, height: 1 });
  const [point, setPoint] = useState({ x: 0.5, y: 0.5 });
  const [drawing, setDrawing] = useState(false);
  const [future, setFuture] = useState<PhotoEdits[]>([]);
  function change(next: PhotoEdits) {
    if (!validEdits(next)) return;
    setHistory((h) => [...h.slice(-29), value]);
    setFuture([]);
    onChange(next);
  }
  function trim(edge: 'left' | 'right' | 'top' | 'bottom', delta: number) {
    const crop = { ...value.crop };
    if (edge === 'left') {
      crop.x += delta;
      crop.width -= delta;
    }
    if (edge === 'right') crop.width -= delta;
    if (edge === 'top') {
      crop.y += delta;
      crop.height -= delta;
    }
    if (edge === 'bottom') crop.height -= delta;
    for (const key of Object.keys(crop) as (keyof typeof crop)[])
      crop[key] = Math.round(crop[key] * 10000) / 10000;
    change({ ...value, crop });
  }
  return (
    <View style={{ gap: 8 }}>
      <Txt>
        Crop the edges, then tap around the garment to keep a polygon. Three or more points apply
        the mask. Coordinates stay tied to this normalized source.
      </Txt>
      <View
        accessibilityLabel="Garment mask editor; tap to add polygon points"
        onStartShouldSetResponder={() => drawing}
        onLayout={(e) => setBox(e.nativeEvent.layout)}
        onResponderRelease={(e) =>
          change({
            ...value,
            polygon: [
              ...value.polygon,
              {
                x: Math.max(0, Math.min(1, e.nativeEvent.locationX / box.width)),
                y: Math.max(0, Math.min(1, e.nativeEvent.locationY / box.height)),
              },
            ],
          })
        }
        style={{
          width: '100%',
          aspectRatio: photo.metadata.width / photo.metadata.height,
          maxHeight: 420,
        }}
      >
        <Image
          source={{ uri: photo.data }}
          style={{ position: 'absolute', width: '100%', height: '100%' }}
          resizeMode="stretch"
        />
        <Svg
          pointerEvents="none"
          width="100%"
          height="100%"
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
        >
          <Rect
            x={value.crop.x * 1000}
            y={value.crop.y * 1000}
            width={value.crop.width * 1000}
            height={value.crop.height * 1000}
            fill="transparent"
            stroke="#C44A00"
            strokeWidth={5}
          />
          <Polygon
            points={value.polygon.map((p) => `${p.x * 1000},${p.y * 1000}`).join(' ')}
            fill="rgba(0,180,180,.18)"
            stroke="#00A0A0"
            strokeWidth={5}
          />
          {value.polygon.map((p, i) => (
            <Circle key={i} cx={p.x * 1000} cy={p.y * 1000} r={9} fill="#00A0A0" />
          ))}
          <Circle
            cx={point.x * 1000}
            cy={point.y * 1000}
            r={12}
            fill="white"
            stroke="black"
            strokeWidth={3}
          />
        </Svg>
      </View>
      <Button
        title={drawing ? 'Finish outlining' : 'Start outlining garment'}
        onPress={() => setDrawing((value) => !value)}
        secondary
      />
      <Txt>Crop boundary (5% steps)</Txt>
      {(['left', 'right', 'top', 'bottom'] as const).map((edge) => (
        <View key={edge} style={{ flexDirection: 'row', gap: 8 }}>
          <Button title={`Crop ${edge}`} onPress={() => trim(edge, 0.05)} secondary />
          <Button title={`Restore ${edge}`} onPress={() => trim(edge, -0.05)} secondary />
        </View>
      ))}
      <Txt>
        Accessible mask cursor: {Math.round(point.x * 100)}% across, {Math.round(point.y * 100)}%
        down. {value.polygon.length} points.
      </Txt>
      {(
        [
          ['left', -0.05, 0],
          ['right', 0.05, 0],
          ['up', 0, -0.05],
          ['down', 0, 0.05],
        ] as const
      ).map(([direction, x, y]) => (
        <Button
          key={direction}
          title={`Mask cursor ${direction}`}
          onPress={() =>
            setPoint((p) => ({
              x: Math.max(0, Math.min(1, p.x + x)),
              y: Math.max(0, Math.min(1, p.y + y)),
            }))
          }
          secondary
        />
      ))}
      <Button
        title="Add mask cursor point"
        onPress={() => change({ ...value, polygon: [...value.polygon, point] })}
        secondary
        disabled={value.polygon.length >= 64}
      />
      <Button
        title="Undo crop or mask"
        disabled={!history.length}
        secondary
        onPress={() => {
          const previous = history.at(-1);
          if (previous) {
            onChange(previous);
            setFuture((f) => [...f, value]);
            setHistory((h) => h.slice(0, -1));
          }
        }}
      />
      <Button
        title="Redo crop or mask"
        disabled={!future.length}
        secondary
        onPress={() => {
          const next = future.at(-1);
          if (next) {
            setHistory((h) => [...h.slice(-29), value]);
            onChange(next);
            setFuture((f) => f.slice(0, -1));
          }
        }}
      />
      <Button title="Clear mask" onPress={() => change({ ...value, polygon: [] })} secondary />
      <Button title="Reset crop and mask" onPress={() => change(emptyPhotoEdits)} secondary />
    </View>
  );
}
