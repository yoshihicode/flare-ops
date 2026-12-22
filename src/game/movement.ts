import type { Stance } from './types';
import { GAME_TUNING } from './tuning';

export interface MoveSpeedInput {
  stance: Stance;
  isSprinting: boolean;
  /** -1 (back) .. 1 (forward) */
  moveFwd: number;
  /** -1 (left) .. 1 (right) */
  moveRight: number;
  ads: boolean;
  bandaging: boolean;
  landingSlow: boolean;
  carryingFlag: boolean;
  /** WEAPON_SPECS[...].mobilityFactor of the weapon in hand */
  mobilityFactor: number;
}

type MovementTuning = typeof GAME_TUNING.movement;

/**
 * How much of full speed the input direction allows: forward 1.0, sideways strafeSpeedMult,
 * backwards backwardSpeedMult, diagonals blended by how much of each component they contain.
 */
export function directionSpeedMult(moveFwd: number, moveRight: number, t: MovementTuning = GAME_TUNING.movement): number {
  const len = Math.hypot(moveFwd, moveRight);
  if (len < 1e-6) return 0;
  const f = moveFwd / len;
  const r = moveRight / len;
  return f * f * (f > 0 ? 1 : t.backwardSpeedMult) + r * r * t.strafeSpeedMult;
}

/**
 * Target horizontal speed (m/s) for an actor's current input. Pure: shared by the client and,
 * later, the multiplayer server so both move players identically.
 */
export function computeMoveSpeed(i: MoveSpeedInput, t: MovementTuning = GAME_TUNING.movement): number {
  let speed =
    i.stance === 'prone' ? t.proneSpeed : i.stance === 'crouch' ? t.crouchSpeed : i.isSprinting ? t.sprintSpeed : t.walkSpeed;
  speed *= directionSpeedMult(i.moveFwd, i.moveRight, t);
  if (i.ads) speed *= 0.55;
  if (i.bandaging) speed *= 0.45;
  if (i.landingSlow) speed *= 0.68;
  if (i.carryingFlag) speed *= GAME_TUNING.ctf.carrierSpeedMult;
  return speed * i.mobilityFactor;
}
