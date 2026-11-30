import spruceUrl from '../assets/spruce.webp?inline';
import pineUrl from '../assets/pine.webp?inline';
import deadwoodUrl from '../assets/deadwood.webp?inline';
import graniteUrl from '../assets/granite.webp?inline';

function loadSprite(url: string) {
  const sprite = new Image();
  sprite.src = url;
  return sprite;
}

export const woodlandArt = {
  spruce:loadSprite(spruceUrl),
  pine:loadSprite(pineUrl),
  deadwood:loadSprite(deadwoodUrl),
  granite:loadSprite(graniteUrl),
};
