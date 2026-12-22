import type { GameManifest } from '@partybox/shared';

export const partyTriviaManifest: GameManifest = {
  id: 'party-trivia',
  name: 'Đố Vui Tốc Độ',
  shortDescription: 'Trả lời nhanh 4 đáp án A-B-C-D tranh điểm tốc độ và chuỗi thắng liên hoàn!',
  accentColor: '#f59e0b',
  iconEmoji: '⚡',
  category: 'trivia',
  minPlayers: 2,
  maxPlayers: 16,
  estimatedMinutes: '3-6 phút',
  tags: ['Tốc độ', 'Đố mẹo', 'Kiến thức'],
  howToPlay: [
    'Mỗi câu hỏi hiện 4 lựa chọn lớn dễ bấm trên điện thoại.',
    'Trả lời đúng càng nhanh điểm càng cao — giữ chuỗi đúng liên tiếp (Streak) để nhận điểm thưởng!',
    'Sau mỗi câu sẽ có giải thích thú vị và bảng xếp hạng trực tiếp.',
  ],
  configFields: [
    {
      key: 'category',
      label: 'Chủ đề câu hỏi',
      type: 'select',
      defaultValue: 'all',
      options: [
        { value: 'all', label: '🎲 Tổng hợp mọi chủ đề' },
        { value: 'vietnam', label: '🇻🇳 Khám phá Việt Nam' },
        { value: 'riddle', label: '🧠 Đố mẹo hại não' },
        { value: 'science', label: '🔬 Khoa học & Thế giới' },
        { value: 'pop', label: '🎬 Giải trí & Đời sống' },
      ],
    },
    {
      key: 'questionCount',
      label: 'Số câu hỏi',
      type: 'number',
      min: 5,
      max: 15,
      step: 1,
      unit: 'câu',
      defaultValue: 8,
    },
    {
      key: 'questionSeconds',
      label: 'Thời gian mỗi câu',
      type: 'number',
      min: 10,
      max: 25,
      step: 5,
      unit: 'giây',
      defaultValue: 15,
    },
  ],
  defaultConfig: {
    category: 'all',
    questionCount: 8,
    questionSeconds: 15,
  },
};
