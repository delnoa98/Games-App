/** Fold mode's on-screen controls: [button on a standard controller, short name]. A picks and B goes back in every menu. */
const t = (s: string) => s.split(', ').map((p) => p.split(':'));
export const FOLD: Record<string, string[][]> = {
  'dead-siege': t('Left stick:Walk, Right stick:Look, RT:Fire, LT:Aim, A:Use, X:Reload, Y:Swap, B:Knife, RB:Grenade, LB:Place, L3:Sprint, Start:Pause'),
  'skyward-aces': t('Left stick:Steer, RT:Guns, A:Pick, X:Missile, B:Bomb, Y:Flares, LT:Boost, Select:View, Start:Pause'),
  'quickscope-ops': t('Left stick:Walk, Right stick:Look, RT:Shoot, A:Pick, X:Reload, B:Back, Start:Pause'),
  'sideways-club': t('Left stick:Steer, RT:Gas, X:E-brake, RB:Boost, A:Pick, B:Back, Y:View, Start:Pause'),
  'midnight-quarter': t('Left stick:Menus, RT:Gas / shift, X:Nitrous, A:Pick, B:Back, Y:View, LB:Tab left, RB:Tab right'),
  'light-bikes': t('Left stick:Turn, RT:Boost, A:Jump, B:Back, Y:View, Start:Pause'),
  'gridiron-mobile': t('Left stick:Move, RT:Sprint, A:A, B:B, X:X, Y:Y, RB:RB, LB:Slide, Start:Pause'),
  'night-orbit': t('Left stick:Camera, Right stick:Zoom, RT:Fire, X:Flares, Y:Air strike, A:Pick, B:View, LB:Gun left, RB:Gun right, Start:Pause'),
  'scrap-tower': t('Left stick:Run and climb, A:Jump, B:Back'),
  'money-rack': t('Left stick:Menus, A:Shoot, B:Back, Y:View'),
};
