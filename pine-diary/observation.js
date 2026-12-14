export const stages = [
  { id: 'needles', label: '松针', prompt: '这组松针健康吗？' },
  { id: 'branches', label: '树枝', prompt: '这根树枝健康吗？' },
  { id: 'bark', label: '树皮', prompt: '这块树皮健康吗？' }
]

function shuffled(items, random) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export function createObservationRound(bank, random = Math.random) {
  const ids = new Set()
  const images = new Set()
  for (const item of bank) {
    if (!stages.some(stage => stage.id === item.category) ||
        !['healthy', 'abnormal'].includes(item.answer) ||
        !item.id || !item.image || !item.feature || !item.explanation ||
        ids.has(item.id) || images.has(item.image)) {
      throw new Error('观察题库存在无效或重复的图片配置。')
    }
    ids.add(item.id)
    images.add(item.image)
  }
  const questions = stages.flatMap(stage => {
    const candidates = shuffled(bank.filter(item => item.category === stage.id), random)
    const healthy = candidates.find(item => item.answer === 'healthy')
    const abnormal = candidates.find(item => item.answer === 'abnormal')
    if (candidates.length < 3 || !healthy || !abnormal) throw new Error(stage.label + '题库需要至少三张不同照片，并包含两种答案。')
    const third = candidates.find(item => item !== healthy && item !== abnormal)
    return shuffled([healthy, abnormal, third], random)
  })

  const records = []
  let cursor = 0
  return {
    get current() { return questions[cursor] },
    get number() { return cursor % 3 + 1 },
    get complete() { return cursor === questions.length },
    submit(answer) {
      const question = questions[cursor]
      if (!question || records.length !== cursor || !['healthy', 'abnormal'].includes(answer)) return null
      const record = {
        questionId: question.id,
        category: question.category,
        answer,
        correctAnswer: question.answer,
        correct: answer === question.answer
      }
      records.push(record)
      return record
    },
    advance() {
      if (cursor < questions.length && records.length === cursor + 1) cursor++
    },
    summary() {
      return {
        scores: Object.fromEntries(stages.map(stage => [
          stage.id, records.filter(item => item.category === stage.id && item.correct).length
        ])),
        answers: records.map(record => ({ ...record }))
      }
    }
  }
}
