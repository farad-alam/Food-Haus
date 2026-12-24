export const PREP_MINUTES = 20;

export function splitDeliveryMinutes(totalMinutes: number): { prep: number; delivery: number } {
  if (totalMinutes <= PREP_MINUTES) return { prep: totalMinutes, delivery: 0 };
  return { prep: PREP_MINUTES, delivery: totalMinutes - PREP_MINUTES };
}

export function formatDeliverySplit(totalMinutes: number): string {
  const { prep, delivery } = splitDeliveryMinutes(totalMinutes);
  if (delivery <= 0) return `~${prep} min`;
  return `~${prep} min prep + ~${delivery} min delivery`;
}

export function formatDeliveryRangeSplit(minutes: number[]): { total: string; split: string; deliveryPart: string } | null {
  if (minutes.length === 0) return null;
  const min = Math.min(...minutes);
  const max = Math.max(...minutes);
  const total = min === max ? `~${min} min` : `${min}–${max} min`;
  const rideMin = Math.max(0, min - PREP_MINUTES);
  const rideMax = Math.max(0, max - PREP_MINUTES);
  if (rideMax === 0) return { total, split: total, deliveryPart: total };
  const deliveryPart = rideMin === rideMax ? `~${rideMin} min` : `${rideMin}–${rideMax} min`;
  return {
    total,
    deliveryPart,
    split: `~${PREP_MINUTES} min prep + ${deliveryPart} delivery`,
  };
}
