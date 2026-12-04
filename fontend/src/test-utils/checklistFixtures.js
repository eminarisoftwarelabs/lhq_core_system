// A small GET /public/checklist/catalog/ response for checklist tests.

const topic = (id, chapter, number, name, extended_only = false) => ({ id, chapter, number, name, extended_only, order: id })

export const CATALOG = {
  year_groups: [5, 6, 7, 8, 9, 10, 11, 12, 13],
  form_token: 'signed-token',
  time_brackets: [
    { value: 'MORNING', label: 'Mornings', from: '08:00', to: '12:00' },
    { value: 'AFTERNOON', label: 'Afternoons', from: '12:00', to: '17:00' },
  ],
  levels: [
    {
      id: 1,
      name: 'Primary (Year 6)',
      year_groups: [5, 6],
      subjects: [{ id: 10, name: 'Mathematics', code: '0096', has_paper: false, topics: [topic(101, 'Number', '1.1', 'Counting')] }],
    },
    {
      id: 3,
      name: 'IGCSE',
      year_groups: [10, 11],
      subjects: [
        {
          id: 30,
          name: 'Mathematics',
          code: '0580',
          has_paper: true,
          topics: [
            topic(301, 'Number', '1.1', 'Number 1'),
            topic(302, 'Number', '1.2', 'Number 2'),
            topic(303, 'Number', '1.18', 'Surds', true),
            topic(304, 'Algebra', '2.1', 'Algebra 1'),
          ],
        },
        { id: 31, name: 'Physics', code: '0625', has_paper: true, topics: [topic(311, '', '', 'Forces')] },
        { id: 32, name: 'Accounting', code: '0452', has_paper: false, topics: [topic(321, '', '', 'Ledgers')] },
      ],
    },
  ],
}
