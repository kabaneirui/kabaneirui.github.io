/** Shared storybook animal art; facing is presentation-only, never part of a farm save. */
export const MANOR_ANIMALS=Object.freeze(['rabbit','sheep','chicken']);
export const ANIMAL_FOOT_ANCHOR=232/256;
export function animalArtPath(kind,view='front'){
  if(!MANOR_ANIMALS.includes(kind)||!['front','back'].includes(view))return null;
  return `./art/estate/${kind}-${view}-v3.png`;
}
export function animalFrame(kind,heading='front-right'){
  if(!MANOR_ANIMALS.includes(kind))return null;
  const direction=['front-right','front-left','back-right','back-left'].includes(heading)?heading:'front-right';
  return {key:`${kind}-${direction.startsWith('back')?'back':'front'}`,flip:direction.endsWith('left')};
}
