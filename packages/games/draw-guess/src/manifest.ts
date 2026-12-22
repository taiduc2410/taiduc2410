import type { GameManifest } from '@partybox/shared';

export const drawGuessManifest: GameManifest = {
  id: 'draw-guess',
  name: 'Vẽ & Đoán',
  shortDescription: 'Một người vẽ bằng ngón tay theo từ khóa, cả phòng tranh nhau đoán nhanh nhất!',
  accentColor: '#06b6d4',
  iconEmoji: '🎨',
  category: 'creative',
  minPlayers: 2,
  maxPlayers: 12,
  estimatedMinutes: '5-12 phút',
  tags: ['Sáng tạo', 'Vẽ cảm ứng', 'Đoán nhanh'],
  howToPlay: [
    'Mỗi lượt, một người sẽ chọn 1 trong 3 từ khóa tiếng Việt và vẽ minh họa trên điện thoại.',
    'Những người còn lại nhìn nét vẽ trực tiếp và gõ đáp án (không cần gõ dấu vẫn tính đúng!).',
    'Đoán càng nhanh điểm càng cao, người vẽ càng dễ hiểu cũng được thưởng thêm điểm!',
  ],
  configFields: [
    {
      key: 'category',
      label: 'Chủ đề hình vẽ',
      type: 'select',
      defaultValue: 'all',
      options: [
        { value: 'all', label: '🎲 Tất cả chủ đề' },
        { value: 'animals', label: '🐾 Động vật' },
        { value: 'food', label: '🍉 Đồ ăn & Thức uống' },
        { value: 'objects', label: '🚀 Đồ vật & Thiên nhiên' },
        { value: 'actions', label: '🎭 Hành động & Nghề nghiệp' },
      ],
    },
    {
      key: 'rounds',
      label: 'Số vòng chơi',
      type: 'number',
      min: 1,
      max: 3,
      step: 1,
      unit: 'vòng',
      defaultValue: 2,
    },
    {
      key: 'drawSeconds',
      label: 'Thời gian mỗi lượt vẽ',
      type: 'number',
      min: 45,
      max: 120,
      step: 15,
      unit: 'giây',
      defaultValue: 75,
    },
  ],
  defaultConfig: {
    category: 'all',
    rounds: 2,
    drawSeconds: 75,
  },
};
