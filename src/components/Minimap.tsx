import React from 'react';
import { HudState, MapId } from '../game/types';
import {
  METRO_APARTMENT,
  METRO_ARCADE,
  METRO_FACADES,
  METRO_HIGHWAY,
  METRO_OFFICE,
  METRO_PARK,
  METRO_PARKING,
  METRO_POND,
  METRO_SHOPS,
  METRO_SUBWAY,
} from '../game/metropolisLayout';
import { PLANT_BUND, PLANT_CHANNEL, PLANT_CONTROL, PLANT_GANTRY, PLANT_HALF, PLANT_RACK, PLANT_RACK2, PLANT_SPHERES, PLANT_TANKS, PLANT_TOWER, PLANT_WAREHOUSE, PLANT_WORKSHOP, PLANT_GATEHOUSE, PLANT_COLUMN2 } from '../game/plantLayout';
import { SUB_B1, SUB_B2, SUB_BLOCK_EDGE, SUB_CAR, SUB_EXITS, SUB_FOOT, SUB_HALF, SUB_ROADS, SUB_TRAINS } from '../game/subwayLayout';
import { VIL_GROVE, VIL_HILL, VIL_HOUSES, VIL_MARKET, VIL_MOSQUE, VIL_WADI, vilWadiCentre } from '../game/villageLayout';
import { tx } from '../i18n';

interface MinimapProps {
  hud: HudState;
}

const MINIMAP_SIZE = 144;
const MINIMAP_HALF = MINIMAP_SIZE / 2;

const METRO_ENTERABLE: ReadonlyArray<{ id: string; x0: number; x1: number; z0: number; z1: number }> = [
  { id: 'office', ...METRO_OFFICE },
  { id: 'apartment', ...METRO_APARTMENT },
  { id: 'parking', ...METRO_PARKING },
  { id: 'arcade', ...METRO_ARCADE },
  { id: 'shop-a', ...METRO_SHOPS[0] },
  { id: 'shop-b', ...METRO_SHOPS[1] },
];

const TOWER_SUITES: ReadonlyArray<readonly [number, number, number, number]> = [
  [-28, -28, 12.3, 10.8],
  [-12.3, -28, 8.5, 10.8],
  [3.8, -28, 8.5, 10.8],
  [15.7, -28, 12.3, 10.8],
  [-28, 17.2, 12.3, 10.8],
  [-12.3, 17.2, 8.5, 10.8],
  [3.8, 17.2, 8.5, 10.8],
  [15.7, 17.2, 12.3, 10.8],
];

const MinimapTerrain = React.memo<{ mapId: MapId; towerFloor: number; scale: number }>(
  ({ mapId, towerFloor, scale }) => {
    const toMapX = (wx: number) => MINIMAP_HALF + wx * scale;
    const toMapY = (wz: number) => MINIMAP_HALF + wz * scale;

    return (
      <>
        <line x1={MINIMAP_HALF} y1={0} x2={MINIMAP_HALF} y2={MINIMAP_SIZE} stroke="#1e293b" strokeWidth="0.7" />
        <line x1={0} y1={MINIMAP_HALF} x2={MINIMAP_SIZE} y2={MINIMAP_HALF} stroke="#1e293b" strokeWidth="0.7" />

        {mapId === 'valley' && (
            <>
              {/* Central Ravine */}
              <rect x={toMapX(-18)} y={0} width={36 * scale} height={MINIMAP_SIZE} fill="#082f49" fillOpacity="0.24" />
              {/* Main Central Truss Bridge */}
              <rect
                x={toMapX(-24)}
                y={toMapY(-4.4)}
                width={48 * scale}
                height={8.8 * scale}
                fill="#0284c7"
                fillOpacity="0.28"
                stroke="#38bdf8"
                strokeWidth="0.9"
              />
              {/* North Suspension Bridge */}
              <rect
                x={toMapX(-28)}
                y={toMapY(-58.6)}
                width={56 * scale}
                height={5.2 * scale}
                fill="#0d9488"
                fillOpacity="0.24"
                stroke="#2dd4bf"
                strokeWidth="0.8"
              />
              {/* South Low Dam */}
              <rect
                x={toMapX(-24)}
                y={toMapY(50.2)}
                width={48 * scale}
                height={7.6 * scale}
                fill="#d97706"
                fillOpacity="0.22"
                stroke="#f59e0b"
                strokeWidth="0.8"
              />
              {/* East 2F Command Complex */}
              <rect
                x={toMapX(50)}
                y={toMapY(-20)}
                width={32 * scale}
                height={36 * scale}
                fill="#0f172a"
                stroke="#22d3ee"
                strokeWidth="1"
              />
              {/* West Ridge Bunker */}
              <rect
                x={toMapX(-83)}
                y={toMapY(-21)}
                width={34 * scale}
                height={38 * scale}
                fill="#0f172a"
                stroke="#2dd4bf"
                strokeWidth="1"
              />
              {/* North Radar Outpost */}
              <rect
                x={toMapX(24)}
                y={toMapY(-76)}
                width={8 * scale}
                height={8 * scale}
                fill="#0f172a"
                stroke="#38bdf8"
                strokeWidth="0.8"
              />
            </>
        )}

        {mapId === 'citadel' && (
            <>
              {/* Sunken Central Plaza */}
              <rect
                x={toMapX(-35)}
                y={toMapY(-36)}
                width={70 * scale}
                height={72 * scale}
                fill="#082f49"
                fillOpacity="0.24"
              />
              {/* North Mega Citadel */}
              <rect
                x={toMapX(-18)}
                y={toMapY(-75)}
                width={36 * scale}
                height={26 * scale}
                fill="#0f172a"
                stroke="#2dd4bf"
                strokeWidth="1"
              />
              {/* South Mega Citadel */}
              <rect
                x={toMapX(-18)}
                y={toMapY(49)}
                width={36 * scale}
                height={26 * scale}
                fill="#0f172a"
                stroke="#22d3ee"
                strokeWidth="1"
              />
              {/* Central High Skybridge */}
              <rect
                x={toMapX(-4.2)}
                y={toMapY(-49.2)}
                width={8.4 * scale}
                height={98.4 * scale}
                fill="#0284c7"
                fillOpacity="0.28"
                stroke="#38bdf8"
                strokeWidth="0.9"
              />
              {/* East & West Flank Catwalks & Bastions */}
              <rect
                x={toMapX(-42.6)}
                y={toMapY(-48)}
                width={5.2 * scale}
                height={96 * scale}
                fill="none"
                stroke="#64748b"
                strokeWidth="0.7"
              />
              <rect
                x={toMapX(37.4)}
                y={toMapY(-48)}
                width={5.2 * scale}
                height={96 * scale}
                fill="none"
                stroke="#64748b"
                strokeWidth="0.7"
              />
              <rect
                x={toMapX(-79)}
                y={toMapY(-13)}
                width={18 * scale}
                height={26 * scale}
                fill="#0f172a"
                stroke="#f59e0b"
                strokeWidth="0.9"
              />
              <rect
                x={toMapX(61)}
                y={toMapY(-13)}
                width={18 * scale}
                height={26 * scale}
                fill="#0f172a"
                stroke="#22d3ee"
                strokeWidth="0.9"
              />
            </>
        )}

        {mapId === 'harbor' && (
            <>
              {/* Mega Drydock Basin */}
              <rect
                x={toMapX(-44)}
                y={toMapY(-56)}
                width={88 * scale}
                height={112 * scale}
                fill="#082f49"
                fillOpacity="0.26"
                stroke="#1e293b"
                strokeWidth="0.8"
              />
              {/* Main Overhead Viaduct */}
              <rect
                x={toMapX(-54)}
                y={toMapY(-4.6)}
                width={108 * scale}
                height={9.2 * scale}
                fill="#f59e0b"
                fillOpacity="0.22"
                stroke="#f59e0b"
                strokeWidth="0.9"
              />
              {/* North Cargo Overpass */}
              <rect
                x={toMapX(-50)}
                y={toMapY(-41.2)}
                width={100 * scale}
                height={6.4 * scale}
                fill="#0284c7"
                fillOpacity="0.2"
                stroke="#38bdf8"
                strokeWidth="0.8"
              />
              {/* East 3F Port Terminal */}
              <rect
                x={toMapX(56)}
                y={toMapY(-26)}
                width={32 * scale}
                height={46 * scale}
                fill="#0f172a"
                stroke="#38bdf8"
                strokeWidth="1"
              />
              {/* West Customs Warehouse */}
              <rect
                x={toMapX(-88)}
                y={toMapY(-24)}
                width={32 * scale}
                height={50 * scale}
                fill="#0f172a"
                stroke="#2dd4bf"
                strokeWidth="1"
              />
            </>
        )}

        {mapId === 'subway' && (
          <>
            {/* roads and facade edge */}
            {SUB_ROADS.map((r, i) => (
              <rect key={i} x={toMapX(-SUB_HALF)} y={toMapY(r.z0)} width={SUB_HALF * 2 * scale} height={(r.z1 - r.z0) * scale} fill="#334155" fillOpacity="0.55" />
            ))}
            <rect x={toMapX(-66)} y={toMapY(-SUB_BLOCK_EDGE)} width={132 * scale} height={SUB_BLOCK_EDGE * 2 * scale} fill="none" stroke="#f59e0b" strokeOpacity="0.45" strokeWidth="0.8" strokeDasharray="3 2" />
            {/* underground: footprint, platforms, tracks, trains, concourse */}
            <rect x={toMapX(SUB_FOOT.x0)} y={toMapY(SUB_FOOT.z0)} width={(SUB_FOOT.x1 - SUB_FOOT.x0) * scale} height={(SUB_FOOT.z1 - SUB_FOOT.z0) * scale} fill="#082f49" fillOpacity="0.35" stroke="#0284c7" strokeWidth="0.5" strokeDasharray="2 1.5" />
            {[SUB_B2.platN, SUB_B2.platS].map((p, i) => (
              <rect key={i} x={toMapX(-SUB_B2.endX)} y={toMapY(p.z0)} width={SUB_B2.endX * 2 * scale} height={(p.z1 - p.z0) * scale} fill="#64748b" fillOpacity="0.35" />
            ))}
            {SUB_TRAINS.map((t, i) => {
              const zc = t.track === 'N' ? SUB_B2.platN.z1 + 0.1 + SUB_CAR.width / 2 : SUB_B2.platS.z0 - 0.1 - SUB_CAR.width / 2;
              const len = t.cars * SUB_CAR.len + (t.cars - 1) * SUB_CAR.gap;
              return <rect key={i} x={toMapX(t.x0)} y={toMapY(zc - SUB_CAR.width / 2)} width={len * scale} height={SUB_CAR.width * scale} fill="#cbd5e1" fillOpacity="0.7" />;
            })}
            <rect x={toMapX(SUB_B1.x0)} y={toMapY(SUB_B1.z0)} width={(SUB_B1.x1 - SUB_B1.x0) * scale} height={(SUB_B1.z1 - SUB_B1.z0) * scale} fill="none" stroke="#38bdf8" strokeWidth="0.6" />
            {SUB_EXITS.map((s, i) => (
              <rect key={i} x={toMapX(s.x0)} y={toMapY(s.z0)} width={(s.x1 - s.x0) * scale} height={(s.z1 - s.z0) * scale} fill="#0f172a" stroke="#fbbf24" strokeWidth="0.7" />
            ))}
          </>
        )}
        {mapId === 'plant' && (
          <>
            <rect x={toMapX(-PLANT_HALF)} y={toMapY(-PLANT_HALF)} width={PLANT_HALF * 2 * scale} height={PLANT_HALF * 2 * scale} fill="none" stroke="#f59e0b" strokeOpacity="0.45" strokeWidth="0.8" strokeDasharray="3 2" />
            {/* drainage channel */}
            <rect x={toMapX(PLANT_CHANNEL.x0)} y={toMapY(PLANT_CHANNEL.zc - PLANT_CHANNEL.bedHalf)} width={(PLANT_CHANNEL.x1 - PLANT_CHANNEL.x0) * scale} height={PLANT_CHANNEL.bedHalf * 2 * scale} fill="#334155" fillOpacity="0.6" />
            {/* tank farm bund and tanks */}
            <rect x={toMapX(PLANT_BUND.x0)} y={toMapY(PLANT_BUND.z0)} width={(PLANT_BUND.x1 - PLANT_BUND.x0) * scale} height={(PLANT_BUND.z1 - PLANT_BUND.z0) * scale} fill="none" stroke="#78716c" strokeWidth="0.6" />
            {PLANT_TANKS.map((t) => (
              <circle key={t.id} cx={toMapX(t.x)} cy={toMapY(t.z)} r={t.r * scale} fill="#1e293b" stroke="#94a3b8" strokeWidth="0.6" />
            ))}
            {PLANT_SPHERES.map((s, i) => (
              <circle key={i} cx={toMapX(s.x)} cy={toMapY(s.z)} r={s.r * scale} fill="#1e293b" stroke="#94a3b8" strokeWidth="0.6" />
            ))}
            {/* pipe racks (catwalk highlighted) */}
            <rect x={toMapX(PLANT_RACK.x0)} y={toMapY(PLANT_RACK.z0)} width={(PLANT_RACK.x1 - PLANT_RACK.x0) * scale} height={(PLANT_RACK.z1 - PLANT_RACK.z0) * scale} fill="#475569" fillOpacity="0.45" stroke="#64748b" strokeWidth="0.4" />
            <rect x={toMapX(PLANT_RACK.catwalk.x0)} y={toMapY(PLANT_RACK.catwalk.z0)} width={(PLANT_RACK.catwalk.x1 - PLANT_RACK.catwalk.x0) * scale} height={(PLANT_RACK.catwalk.z1 - PLANT_RACK.catwalk.z0) * scale} fill="#ca8a04" fillOpacity="0.7" />
            <rect x={toMapX(PLANT_RACK2.x0)} y={toMapY(PLANT_RACK2.z0)} width={(PLANT_RACK2.x1 - PLANT_RACK2.x0) * scale} height={(PLANT_RACK2.z1 - PLANT_RACK2.z0) * scale} fill="#475569" fillOpacity="0.45" />
            {/* distillation scaffold and columns */}
            <rect x={toMapX(PLANT_TOWER.platform.x0)} y={toMapY(PLANT_TOWER.platform.z0)} width={(PLANT_TOWER.platform.x1 - PLANT_TOWER.platform.x0) * scale} height={(PLANT_TOWER.platform.z1 - PLANT_TOWER.platform.z0) * scale} fill="#0f172a" stroke="#fbbf24" strokeWidth="0.7" />
            <circle cx={toMapX(PLANT_TOWER.cx)} cy={toMapY(PLANT_TOWER.cz)} r={PLANT_TOWER.r * scale} fill="#cbd5e1" />
            <circle cx={toMapX(PLANT_COLUMN2.cx)} cy={toMapY(PLANT_COLUMN2.cz)} r={PLANT_COLUMN2.r * scale} fill="#94a3b8" />
            {/* buildings */}
            {[PLANT_CONTROL, PLANT_WAREHOUSE, PLANT_WORKSHOP, PLANT_GATEHOUSE].map((b, i) => (
              <rect key={i} x={toMapX(b.x0)} y={toMapY(b.z0)} width={(b.x1 - b.x0) * scale} height={(b.z1 - b.z0) * scale} fill="#0f172a" stroke={i === 0 ? '#d6d3d1' : '#64748b'} strokeWidth={i === 0 ? 0.8 : 0.6} />
            ))}
            <rect x={toMapX(PLANT_GANTRY.x0)} y={toMapY(PLANT_GANTRY.z0)} width={(PLANT_GANTRY.x1 - PLANT_GANTRY.x0) * scale} height={(PLANT_GANTRY.z1 - PLANT_GANTRY.z0) * scale} fill="none" stroke="#64748b" strokeWidth="0.5" strokeDasharray="2 1.5" />
            <circle cx={toMapX(-62)} cy={toMapY(66)} r={9 * scale} fill="#1e293b" stroke="#78716c" strokeWidth="0.6" />
          </>
        )}
        {mapId === 'village' && (
          <>
            <rect x={toMapX(-100)} y={toMapY(-100)} width={200 * scale} height={200 * scale} fill="none" stroke="#f59e0b" strokeOpacity="0.45" strokeWidth="0.8" strokeDasharray="3 2" />
            {/* rocky hill */}
            <ellipse cx={toMapX(VIL_HILL.x)} cy={toMapY(VIL_HILL.z)} rx={VIL_HILL.rx * scale} ry={VIL_HILL.rz * scale} fill="#78350f" fillOpacity="0.28" stroke="#92400e" strokeWidth="0.5" />
            {/* wadi */}
            <polyline
              points={Array.from({ length: 41 }, (_, i) => -100 + i * 5).map((x) => `${toMapX(x)},${toMapY(vilWadiCentre(x))}`).join(' ')}
              fill="none"
              stroke="#a16207"
              strokeOpacity="0.55"
              strokeWidth={VIL_WADI.bedHalf * 2 * scale}
            />
            {/* grove and market */}
            <rect x={toMapX(VIL_GROVE.x0)} y={toMapY(VIL_GROVE.z0)} width={(VIL_GROVE.x1 - VIL_GROVE.x0) * scale} height={(VIL_GROVE.z1 - VIL_GROVE.z0) * scale} fill="#365314" fillOpacity="0.3" />
            <rect x={toMapX(VIL_MARKET.x0)} y={toMapY(VIL_MARKET.z0)} width={(VIL_MARKET.x1 - VIL_MARKET.x0) * scale} height={(VIL_MARKET.z1 - VIL_MARKET.z0) * scale} fill="#a16207" fillOpacity="0.18" stroke="#ca8a04" strokeWidth="0.4" strokeDasharray="2 1.5" />
            {/* houses and mosque */}
            {VIL_HOUSES.map((h) => (
              <rect key={h.id} x={toMapX(h.x0)} y={toMapY(h.z0)} width={(h.x1 - h.x0) * scale} height={(h.z1 - h.z0) * scale} fill={h.ruined ? '#292524' : '#1c1917'} stroke={h.storeys === 2 ? '#d6d3d1' : '#78716c'} strokeWidth={h.storeys === 2 ? 0.8 : 0.5} />
            ))}
            <rect x={toMapX(VIL_MOSQUE.court.x0)} y={toMapY(VIL_MOSQUE.court.z0)} width={(VIL_MOSQUE.court.x1 - VIL_MOSQUE.court.x0) * scale} height={(VIL_MOSQUE.court.z1 - VIL_MOSQUE.court.z0) * scale} fill="none" stroke="#a8a29e" strokeWidth="0.6" />
            <rect x={toMapX(VIL_MOSQUE.hall.x0)} y={toMapY(VIL_MOSQUE.hall.z0)} width={(VIL_MOSQUE.hall.x1 - VIL_MOSQUE.hall.x0) * scale} height={(VIL_MOSQUE.hall.z1 - VIL_MOSQUE.hall.z0) * scale} fill="#1c1917" stroke="#d6d3d1" strokeWidth="0.7" />
            <rect x={toMapX(VIL_MOSQUE.minaret.x0)} y={toMapY(VIL_MOSQUE.minaret.z0)} width={4.4 * scale} height={9.6 * scale} fill="#44403c" stroke="#fbbf24" strokeWidth="0.7" />
          </>
        )}
        {mapId === 'metropolis' && (
          <>
            {/* 200m block edge */}
            <rect x={toMapX(-100)} y={toMapY(-100)} width={200 * scale} height={200 * scale} fill="none" stroke="#f59e0b" strokeOpacity="0.45" strokeWidth="0.8" strokeDasharray="3 2" />
            {/* Park, pond */}
            <rect x={toMapX(METRO_PARK.x0)} y={toMapY(METRO_PARK.z0)} width={(METRO_PARK.x1 - METRO_PARK.x0) * scale} height={(METRO_PARK.z1 - METRO_PARK.z0) * scale} fill="#14532d" fillOpacity="0.35" stroke="#166534" strokeWidth="0.5" />
            <rect x={toMapX(METRO_POND.x0)} y={toMapY(METRO_POND.z0)} width={(METRO_POND.x1 - METRO_POND.x0) * scale} height={(METRO_POND.z1 - METRO_POND.z0) * scale} fill="#0c4a6e" fillOpacity="0.6" />
            {/* Station below the crossing */}
            <rect x={toMapX(METRO_SUBWAY.x0)} y={toMapY(METRO_SUBWAY.z0)} width={(METRO_SUBWAY.x1 - METRO_SUBWAY.x0) * scale} height={(METRO_SUBWAY.z1 - METRO_SUBWAY.z0) * scale} fill="#082f49" fillOpacity="0.3" stroke="#0284c7" strokeWidth="0.5" strokeDasharray="2 1.5" />
            {/* Facade-only towers */}
            {METRO_FACADES.map((f) => (
              <rect key={f.name} x={toMapX(f.x0)} y={toMapY(f.z0)} width={(f.x1 - f.x0) * scale} height={(f.z1 - f.z0) * scale} fill="#1e293b" stroke="#334155" strokeWidth="0.5" />
            ))}
            {/* Enterable buildings */}
            {METRO_ENTERABLE.map((b) => (
              <rect key={b.id} x={toMapX(b.x0)} y={toMapY(b.z0)} width={(b.x1 - b.x0) * scale} height={(b.z1 - b.z0) * scale} fill="#0f172a" stroke="#64748b" strokeWidth="0.7" />
            ))}
            {/* Expressway */}
            <rect x={toMapX(-100)} y={toMapY(METRO_HIGHWAY.z0)} width={200 * scale} height={(METRO_HIGHWAY.z1 - METRO_HIGHWAY.z0) * scale} fill="#475569" fillOpacity="0.35" stroke="#94a3b8" strokeWidth="0.5" />
          </>
        )}

        {mapId === 'tower' && (
            <>
              {/* 56m x 56m Curtain Wall Building Footprint */}
              <rect
                x={toMapX(-28)}
                y={toMapY(-28)}
                width={56 * scale}
                height={56 * scale}
                fill="#0f172a"
                fillOpacity="0.55"
                stroke="#38bdf8"
                strokeWidth="1"
              />
              {/* Main E-W & N-S Hallway Corridors */}
              <rect
                x={toMapX(-28)}
                y={toMapY(-17.2)}
                width={56 * scale}
                height={3.4 * scale}
                fill="#1e293b"
                fillOpacity="0.45"
                stroke="#475569"
                strokeWidth="0.6"
              />
              <rect
                x={toMapX(-28)}
                y={toMapY(13.8)}
                width={56 * scale}
                height={3.4 * scale}
                fill="#1e293b"
                fillOpacity="0.45"
                stroke="#475569"
                strokeWidth="0.6"
              />
              <rect
                x={toMapX(-15.7)}
                y={toMapY(-28)}
                width={3.4 * scale}
                height={56 * scale}
                fill="#1e293b"
                fillOpacity="0.45"
                stroke="#475569"
                strokeWidth="0.6"
              />
              <rect
                x={toMapX(12.3)}
                y={toMapY(-28)}
                width={3.4 * scale}
                height={56 * scale}
                fill="#1e293b"
                fillOpacity="0.45"
                stroke="#475569"
                strokeWidth="0.6"
              />
              {/* Subdivided Office Suite Rooms */}
              {TOWER_SUITES.map(([ox, oz, ow, od], idx) => (
                <rect
                  key={`tw-${idx}`}
                  x={toMapX(ox)}
                  y={toMapY(oz)}
                  width={ow * scale}
                  height={od * scale}
                  fill="none"
                  stroke="#334155"
                  strokeWidth="0.65"
                />
              ))}
              {/* West & East Fire Stairwell Shafts */}
              <rect
                x={toMapX(-26)}
                y={toMapY(-9)}
                width={6 * scale}
                height={18 * scale}
                fill="#78350f"
                fillOpacity="0.35"
                stroke="#f59e0b"
                strokeWidth="0.8"
              />
              <rect
                x={toMapX(20)}
                y={toMapY(-9)}
                width={6 * scale}
                height={18 * scale}
                fill="#78350f"
                fillOpacity="0.35"
                stroke="#f59e0b"
                strokeWidth="0.8"
              />
              {/* Central Escalators & Open 10-Story Atrium */}
              <rect
                x={toMapX(-8.5)}
                y={toMapY(-9)}
                width={4.3 * scale}
                height={18 * scale}
                fill="#0284c7"
                fillOpacity="0.22"
                stroke="#22d3ee"
                strokeWidth="0.7"
              />
              <rect
                x={toMapX(4.2)}
                y={toMapY(-9)}
                width={4.3 * scale}
                height={18 * scale}
                fill="#0d9488"
                fillOpacity="0.22"
                stroke="#2dd4bf"
                strokeWidth="0.7"
              />
              <rect
                x={toMapX(-4.2)}
                y={toMapY(-8.85)}
                width={8.4 * scale}
                height={17.7 * scale}
                fill="#020617"
                stroke="#38bdf8"
                strokeWidth="0.7"
                strokeDasharray="2 1.5"
              />
              {/* 5F / 8F Atrium Skybridge indicator */}
              {(towerFloor === 5 || towerFloor === 8) && (
                <rect
                  x={toMapX(-2.2)}
                  y={toMapY(-9)}
                  width={4.4 * scale}
                  height={18 * scale}
                  fill="#22d3ee"
                  fillOpacity="0.3"
                  stroke="#22d3ee"
                  strokeWidth="0.8"
                />
              )}
            </>
        )}

        {mapId === 'complex' && (
            <>
              {/* Outer 112m x 112m Campus Courtyard Perimeter */}
              <rect
                x={toMapX(-56)}
                y={toMapY(-56)}
                width={112 * scale}
                height={112 * scale}
                fill="none"
                stroke="#475569"
                strokeOpacity="0.65"
                strokeWidth="0.8"
              />
              {/* Main 88m x 76m 3-Story Building Footprint */}
              <rect
                x={toMapX(-44)}
                y={toMapY(-38)}
                width={88 * scale}
                height={76 * scale}
                fill="#0f172a"
                fillOpacity="0.6"
                stroke="#38bdf8"
                strokeWidth="1"
              />
              {/* Wide North & South Spine Corridors */}
              <rect
                x={toMapX(-38)}
                y={toMapY(-21)}
                width={76 * scale}
                height={4.2 * scale}
                fill="#1e293b"
                fillOpacity="0.5"
                stroke="#475569"
                strokeWidth="0.55"
              />
              <rect
                x={toMapX(-38)}
                y={toMapY(16.8)}
                width={76 * scale}
                height={4.2 * scale}
                fill="#1e293b"
                fillOpacity="0.5"
                stroke="#475569"
                strokeWidth="0.55"
              />
              {/* West & East Cross Corridors */}
              <rect
                x={toMapX(-26)}
                y={toMapY(-38)}
                width={4.0 * scale}
                height={76 * scale}
                fill="#1e293b"
                fillOpacity="0.45"
                stroke="#475569"
                strokeWidth="0.55"
              />
              <rect
                x={toMapX(22)}
                y={toMapY(-38)}
                width={4.0 * scale}
                height={76 * scale}
                fill="#1e293b"
                fillOpacity="0.45"
                stroke="#475569"
                strokeWidth="0.55"
              />
              {/* West & East Wing Stairwells */}
              <rect
                x={toMapX(-38)}
                y={toMapY(-10)}
                width={6 * scale}
                height={20 * scale}
                fill="#78350f"
                fillOpacity="0.35"
                stroke="#f59e0b"
                strokeWidth="0.75"
              />
              <rect
                x={toMapX(32)}
                y={toMapY(-10)}
                width={6 * scale}
                height={20 * scale}
                fill="#78350f"
                fillOpacity="0.35"
                stroke="#f59e0b"
                strokeWidth="0.75"
              />
              {/* Exterior Campus Stairs (W & E) */}
              <rect
                x={toMapX(-47.6)}
                y={toMapY(-10.5)}
                width={3.6 * scale}
                height={17 * scale}
                fill="#0d9488"
                fillOpacity="0.28"
                stroke="#2dd4bf"
                strokeWidth="0.6"
              />
              <rect
                x={toMapX(44)}
                y={toMapY(-6.5)}
                width={3.6 * scale}
                height={17 * scale}
                fill="#0284c7"
                fillOpacity="0.28"
                stroke="#38bdf8"
                strokeWidth="0.6"
              />
              {/* Central Atrium Escalators & Skylight Void */}
              <rect
                x={toMapX(-11.5)}
                y={toMapY(-10)}
                width={7 * scale}
                height={20 * scale}
                fill="#0284c7"
                fillOpacity="0.22"
                stroke="#22d3ee"
                strokeWidth="0.65"
              />
              <rect
                x={toMapX(4.5)}
                y={toMapY(-10)}
                width={7 * scale}
                height={20 * scale}
                fill="#0d9488"
                fillOpacity="0.22"
                stroke="#2dd4bf"
                strokeWidth="0.65"
              />
              <rect
                x={toMapX(-4.5)}
                y={toMapY(-10)}
                width={9 * scale}
                height={20 * scale}
                fill="#020617"
                stroke="#38bdf8"
                strokeWidth="0.7"
                strokeDasharray="2 1.5"
              />
              {/* 2F Skybridge indicator */}
              {towerFloor === 2 && (
                <rect
                  x={toMapX(-2.3)}
                  y={toMapY(-10)}
                  width={4.6 * scale}
                  height={20 * scale}
                  fill="#22d3ee"
                  fillOpacity="0.32"
                  stroke="#22d3ee"
                  strokeWidth="0.8"
                />
              )}
              {/* 3F South Helipad Rooftop Terrace */}
              {towerFloor === 3 && (
                <rect
                  x={toMapX(-6.5)}
                  y={toMapY(17.5)}
                  width={13 * scale}
                  height={13 * scale}
                  fill="#0d9488"
                  fillOpacity="0.24"
                  stroke="#2dd4bf"
                  strokeWidth="0.75"
                />
              )}
            </>
        )}

        {mapId === 'jungle' && (
            <>
              {/* Expanded Winding Mekong-style River */}
              <path
                d={`M ${toMapX(Math.sin(-200 * 0.028) * 14 + Math.cos(-200 * 0.014) * 6)} 0 Q ${toMapX(-18)} ${toMapY(-80)}, ${toMapX(-1)} ${toMapY(-18)} T ${toMapX(14.5)} ${toMapY(24)} T ${toMapX(Math.sin(200 * 0.028) * 14 + Math.cos(200 * 0.014) * 6)} ${MINIMAP_SIZE}`}
                fill="none"
                stroke="#0284c7"
                strokeOpacity="0.34"
                strokeWidth={11 * scale}
              />
              {/* 4 Timber Stream Bridges */}
              <rect x={toMapX(-20)} y={toMapY(-78.4)} width={22 * scale} height={4.8 * scale} fill="#b45309" fillOpacity="0.4" stroke="#f59e0b" strokeWidth="0.7" />
              <rect x={toMapX(-12)} y={toMapY(-20.4)} width={22 * scale} height={4.8 * scale} fill="#b45309" fillOpacity="0.4" stroke="#f59e0b" strokeWidth="0.7" />
              <rect x={toMapX(3.5)} y={toMapY(21.6)} width={22 * scale} height={4.8 * scale} fill="#b45309" fillOpacity="0.4" stroke="#f59e0b" strokeWidth="0.7" />
              <rect x={toMapX(2)} y={toMapY(79.6)} width={22 * scale} height={4.8 * scale} fill="#b45309" fillOpacity="0.4" stroke="#f59e0b" strokeWidth="0.7" />
              {/* Chief Longhouse (2F) & Dual 3F Watchtowers */}
              <rect x={toMapX(-50)} y={toMapY(-15)} width={16 * scale} height={22 * scale} fill="#0f172a" stroke="#2dd4bf" strokeWidth="0.9" />
              <rect x={toMapX(11.5)} y={toMapY(-52.5)} width={9 * scale} height={9 * scale} fill="#0f172a" stroke="#f59e0b" strokeWidth="0.9" />
              <rect x={toMapX(110.5)} y={toMapY(6.5)} width={11 * scale} height={11 * scale} fill="#0f172a" stroke="#f59e0b" strokeWidth="0.9" />
              {/* Central Village Enterable Huts */}
              <rect x={toMapX(-55)} y={toMapY(32)} width={14 * scale} height={16 * scale} fill="#0f172a" stroke="#38bdf8" strokeWidth="0.7" />
              <rect x={toMapX(-59)} y={toMapY(-51)} width={14 * scale} height={14 * scale} fill="#0f172a" stroke="#38bdf8" strokeWidth="0.7" />
              <rect x={toMapX(30.5)} y={toMapY(-28)} width={11 * scale} height={12 * scale} fill="#0f172a" stroke="#22d3ee" strokeWidth="0.7" />
              <rect x={toMapX(42)} y={toMapY(8)} width={12 * scale} height={12 * scale} fill="#0f172a" stroke="#22d3ee" strokeWidth="0.7" />
              <rect x={toMapX(24.5)} y={toMapY(41)} width={11 * scale} height={10 * scale} fill="#0f172a" stroke="#22d3ee" strokeWidth="0.7" />
              <rect x={toMapX(-24)} y={toMapY(55)} width={12 * scale} height={10 * scale} fill="#0f172a" stroke="#334155" strokeWidth="0.7" />
              <rect x={toMapX(48.5)} y={toMapY(-53.5)} width={11 * scale} height={11 * scale} fill="#0f172a" stroke="#334155" strokeWidth="0.7" />
              {/* Outer Deep-Forest Outposts & Hidden Camps */}
              <rect x={toMapX(-125.5)} y={toMapY(-24)} width={15 * scale} height={16 * scale} fill="#0f172a" stroke="#2dd4bf" strokeWidth="0.8" />
              <rect x={toMapX(-114)} y={toMapY(-102)} width={12 * scale} height={12 * scale} fill="#0f172a" stroke="#475569" strokeWidth="0.7" />
              <rect x={toMapX(-111)} y={toMapY(91)} width={14 * scale} height={14 * scale} fill="#0f172a" stroke="#38bdf8" strokeWidth="0.75" />
              <rect x={toMapX(90)} y={toMapY(-107.5)} width={12 * scale} height={11 * scale} fill="#0f172a" stroke="#475569" strokeWidth="0.7" />
              <rect x={toMapX(92)} y={toMapY(90)} width={12 * scale} height={12 * scale} fill="#0f172a" stroke="#475569" strokeWidth="0.7" />
            </>
        )}

        {mapId === 'town' && (
            <>
              {/* Country Cross Streets */}
              <rect x={toMapX(-6)} y={toMapY(-47)} width={12 * scale} height={115 * scale} fill="#1e293b" fillOpacity="0.48" />
              <rect x={toMapX(-76)} y={toMapY(-6)} width={154 * scale} height={12 * scale} fill="#1e293b" fillOpacity="0.48" />
              {/* East Irrigation Canal & Bridges */}
              <rect x={toMapX(43)} y={toMapY(-84)} width={10 * scale} height={168 * scale} fill="#082f49" fillOpacity="0.40" />
              <rect x={toMapX(41.5)} y={toMapY(-5.3)} width={13 * scale} height={10.6 * scale} fill="#475569" fillOpacity="0.55" stroke="#38bdf8" strokeWidth="0.7" />
              <rect x={toMapX(41.5)} y={toMapY(-39.9)} width={13 * scale} height={4.8 * scale} fill="#475569" fillOpacity="0.55" stroke="#38bdf8" strokeWidth="0.6" />
              <rect x={toMapX(41.5)} y={toMapY(35.1)} width={13 * scale} height={4.8 * scale} fill="#475569" fillOpacity="0.55" stroke="#38bdf8" strokeWidth="0.6" />
              {/* 3F Landmark Buildings (Town Hall, Grain Mill, Fire Station) */}
              <rect x={toMapX(-13)} y={toMapY(-65)} width={26 * scale} height={18 * scale} fill="#0f172a" stroke="#f59e0b" strokeWidth="0.95" />
              <rect x={toMapX(-41)} y={toMapY(-34)} width={18 * scale} height={20 * scale} fill="#0f172a" stroke="#f59e0b" strokeWidth="0.9" />
              <rect x={toMapX(60)} y={toMapY(-28)} width={16 * scale} height={18 * scale} fill="#0f172a" stroke="#f59e0b" strokeWidth="0.9" />
              {/* Shops, Inn, Clinic & Rural Houses */}
              <rect x={toMapX(-32)} y={toMapY(11)} width={16 * scale} height={14 * scale} fill="#0f172a" stroke="#38bdf8" strokeWidth="0.8" />
              <rect x={toMapX(15)} y={toMapY(-30)} width={18 * scale} height={16 * scale} fill="#0f172a" stroke="#2dd4bf" strokeWidth="0.8" />
              <rect x={toMapX(16.5)} y={toMapY(12.5)} width={15 * scale} height={15 * scale} fill="#0f172a" stroke="#38bdf8" strokeWidth="0.8" />
              <rect x={toMapX(-65)} y={toMapY(15)} width={14 * scale} height={14 * scale} fill="#0f172a" stroke="#475569" strokeWidth="0.7" />
              <rect x={toMapX(-69)} y={toMapY(-29)} width={14 * scale} height={14 * scale} fill="#0f172a" stroke="#475569" strokeWidth="0.7" />
              <rect x={toMapX(-31)} y={toMapY(40)} width={14 * scale} height={12 * scale} fill="#0f172a" stroke="#475569" strokeWidth="0.7" />
              <rect x={toMapX(17)} y={toMapY(42)} width={14 * scale} height={12 * scale} fill="#0f172a" stroke="#475569" strokeWidth="0.7" />
              <rect x={toMapX(61)} y={toMapY(15)} width={14 * scale} height={14 * scale} fill="#0f172a" stroke="#475569" strokeWidth="0.7" />
              <rect x={toMapX(-62.5)} y={toMapY(-60)} width={13 * scale} height={12 * scale} fill="#0f172a" stroke="#475569" strokeWidth="0.7" />
              <rect x={toMapX(19.5)} y={toMapY(-58)} width={13 * scale} height={12 * scale} fill="#0f172a" stroke="#475569" strokeWidth="0.7" />
              <rect x={toMapX(-5)} y={toMapY(46)} width={10 * scale} height={8 * scale} fill="#0f172a" stroke="#2dd4bf" strokeWidth="0.7" />
            </>
        )}
      </>
    );
  }
);

export const Minimap: React.FC<MinimapProps> = React.memo(({ hud }) => {
  const size = MINIMAP_SIZE;
  const half = MINIMAP_HALF;
  const span =
    hud.mapId === 'metropolis' || hud.mapId === 'village'
      ? 210
      : hud.mapId === 'plant'
        ? 190
        : hud.mapId === 'subway'
        ? 150
      : hud.mapId === 'jungle'
        ? 435
        : hud.mapId === 'tower'
          ? 76
          : hud.mapId === 'complex'
            ? 124
            : 250;
  const scale = size / span;

  const toMapX = (wx: number) => half + wx * scale;
  const toMapY = (wz: number) => half + wz * scale;

  const deg = (-hud.playerYawRad * 180) / Math.PI;
  const px = toMapX(hud.playerX);
  const py = toMapY(hud.playerZ);
  const isMultiFloor = hud.mapId === 'tower' || hud.mapId === 'complex';
  const currentFloor =
    hud.mapId === 'complex'
      ? Math.max(1, Math.min(3, Math.round(hud.playerY / 4.0) + 1))
      : Math.max(1, Math.min(10, Math.round(hud.playerY / 3.8) + 1));

  return (
    <div className="bg-[#060b14]/88 border border-sky-400/25 rounded-md p-2 w-[160px]">
      <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5 font-mono-tabular">
        <span>{tx('戦術レーダー', 'Tactical radar')}</span>
        <span className={isMultiFloor ? 'text-sky-300 font-semibold' : undefined}>
          {isMultiFloor ? `${currentFloor}F · ${hud.playerY.toFixed(1)}m` : `H ${hud.playerY.toFixed(1)}m`}
        </span>
      </div>
      <div className="relative w-[144px] h-[144px] bg-[#040810] border border-slate-800/90 overflow-hidden rounded-sm">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block">
          <MinimapTerrain
            mapId={hud.mapId}
            towerFloor={isMultiFloor ? currentFloor : 0}
            scale={scale}
          />

          {hud.playArea && (
            <>
              <defs>
                <mask id="playAreaMask">
                  <rect x="0" y="0" width={size} height={size} fill="white" />
                  <circle cx={toMapX(0)} cy={toMapY(0)} r={hud.playArea.radius * scale} fill="black" />
                </mask>
              </defs>
              <rect x="0" y="0" width={size} height={size} fill="#020617" fillOpacity="0.6" mask="url(#playAreaMask)" />
              <circle
                cx={toMapX(0)}
                cy={toMapY(0)}
                r={hud.playArea.radius * scale}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="1"
                strokeDasharray="3 2"
              />
            </>
          )}

          {hud.markers.map((m) => {
            const mx = toMapX(m.x);
            const my = toMapY(m.z);
            if (mx < 2 || mx > size - 2 || my < 2 || my > size - 2) return null;

            if (m.type === 'enemy') {
              return <circle key={m.id} cx={mx} cy={my} r={2.5} fill="#f43f5e" />;
            }
            if (m.type === 'ally') {
              return <circle key={m.id} cx={mx} cy={my} r={2.3} fill="#38bdf8" />;
            }
            if (m.type === 'supply') {
              return <rect key={m.id} x={mx - 2.2} y={my - 2.2} width={4.4} height={4.4} fill="#facc15" stroke="#020617" strokeWidth={0.8} />;
            }
            if (m.type === 'flag_enemy' || m.type === 'flag_ally') {
              const col = m.type === 'flag_enemy' ? '#f43f5e' : '#38bdf8';
              const loose = m.label === 'dropped' || m.label === 'carried';
              return (
                <polygon
                  key={m.id}
                  points={`${mx},${my - 4.2} ${mx + 3.8},${my} ${mx},${my + 4.2} ${mx - 3.8},${my}`}
                  fill={col}
                  stroke={loose ? '#fbbf24' : '#020617'}
                  strokeWidth={loose ? 1.4 : 0.7}
                />
              );
            }
            if (m.type === 'goal') {
              const col = m.owner === 'ally' ? '#38bdf8' : '#f43f5e';
              return (
                <g key={m.id}>
                  {m.radius && (
                    <circle cx={mx} cy={my} r={m.radius * scale} fill={col} fillOpacity="0.08" stroke={col} strokeOpacity="0.55" strokeWidth="0.8" strokeDasharray="2 1.5" />
                  )}
                  <rect x={mx - 3.6} y={my - 3.6} width={7.2} height={7.2} fill={col} stroke="#020617" strokeWidth="0.8" />
                  <text x={mx} y={my + 2.4} textAnchor="middle" fontSize="6" fill="#020617" fontWeight="800">
                    G
                  </text>
                </g>
              );
            }
            if (m.type === 'zone') {
              const col = m.owner === 'ally' ? '#38bdf8' : m.owner === 'enemy' ? '#f43f5e' : '#94a3b8';
              return (
                <g key={m.id}>
                  <circle cx={mx} cy={my} r={5.2} fill={col} fillOpacity="0.22" stroke={col} strokeWidth="1" />
                  <text x={mx} y={my + 2.4} textAnchor="middle" fontSize="6.8" fill="#f8fafc" fontWeight="700">
                    {m.label}
                  </text>
                </g>
              );
            }
            if (m.type === 'intel') {
              return <circle key={m.id} cx={mx} cy={my} r={3.3} fill="#f59e0b" stroke="#020617" strokeWidth="0.8" />;
            }
            if (m.type === 'extract') {
              return (
                <circle
                  key={m.id}
                  cx={mx}
                  cy={my}
                  r={5.0}
                  fill="none"
                  stroke="#2dd4bf"
                  strokeWidth="1.2"
                  strokeDasharray="2 1.5"
                />
              );
            }
            if (m.type === 'defense_core') {
              return (
                <g key={m.id}>
                  <circle cx={mx} cy={my} r={5.4} fill="#38bdf8" fillOpacity="0.22" stroke="#38bdf8" strokeWidth="1.1" />
                  <polygon
                    points={`${mx},${my - 3.6} ${mx + 3.4},${my} ${mx},${my + 3.6} ${mx - 3.4},${my}`}
                    fill="#38bdf8"
                    stroke="#020617"
                    strokeWidth="0.6"
                  />
                </g>
              );
            }
            return null;
          })}

          <g transform={`translate(${px}, ${py}) rotate(${deg})`}>
            <path d="M 0 0 L -12 -24 A 28 28 0 0 1 12 -24 Z" fill="#38bdf8" fillOpacity="0.16" />
            <polygon points="0,-4.8 3.4,3.2 0,1.4 -3.4,3.2" fill="#f8fafc" />
          </g>
        </svg>
      </div>
    </div>
  );
});
