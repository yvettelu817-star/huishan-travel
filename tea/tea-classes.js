export const teaClasses = Object.freeze({
  'single-bud': { label:'单芽', outcome:'guide' },
  'bud-one-leaf': { label:'一芽一叶', outcome:'reward', score:84, grade:'一级', freshLeaves:2 },
  'bud-two-leaves': { label:'一芽二叶', outcome:'reward', score:70, grade:'二级', freshLeaves:1 },
  'bud-three-leaves': { label:'一芽三叶', outcome:'retry' }
})
export const teaRewardShapes = Object.keys(teaClasses).filter(shape=>teaClasses[shape].outcome==='reward')

export function primaryTeaShape(shape) {
  switch (shape) {
    case 'bud-one-opening-leaf':
    case 'bud-one-unresolved': return 'bud-one-leaf'
    case 'bud-two-opening-leaves':
    case 'bud-two-unresolved': return 'bud-two-leaves'
    default: return shape
  }
}
