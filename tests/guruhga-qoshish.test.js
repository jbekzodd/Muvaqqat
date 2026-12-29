// Botdagi guruh oynasidan o'quvchi qo'shish: ism bosilganda qo'shiladi yoki chiqariladi, darrov saqlanadi.
process.env.SUPABASE_URL ||= 'http://localhost'; process.env.SUPABASE_KEY ||= 'x'; process.env.BOT_TOKEN ||= '1:x';
jest.mock('../src/services/groups'); jest.mock('../src/models/Student'); jest.mock('../src/services/staff', () => ({ can: (s, p) => s.perms.includes(p) }));
const G = require('../src/services/groups'); const Student = require('../src/models/Student'); const h = require('../src/bot/handlers/staffHandler');
const ctx = (match, perms = ['groups']) => ({ from: { id: 1 }, staff: { id: 't', role: 'owner', perms }, match: [null, match], callbackQuery: { message: {} }, answerCbQuery: jest.fn(), editMessageText: jest.fn(), reply: jest.fn() });
const rows = (c) => c.editMessageText.mock.calls.at(-1)[1].reply_markup.inline_keyboard.flat();
beforeEach(() => {
  G.get.mockResolvedValue({ id: 'g1', name: 'Boshlangich', teacher_id: 't', days: [1], start_time: '18:30', duration_minutes: 90, games_required: 2, memberIds: ['b'] }); G.members.mockResolvedValue([]); G.scheduleText = () => 'Du 18:30'; G.setMember.mockReset().mockResolvedValue();
  Student.findAll.mockResolvedValue([{ id: 'a', name: 'Ali', status: 'approved' }, { id: 'b', name: 'Vali', status: 'approved' }, { id: 'c', name: 'Kutayotgan', status: 'pending' }]);
});
test("guruh oynasida tugma bor, ruxsatsiz xodimda yo'q", async () => {
  let c = ctx('g1'); await h.groupCard(c); expect(rows(c).map((b) => b.callback_data)).toContain('gm:g1');
  c = ctx('g1', []); await h.groupCard(c); expect(rows(c).map((b) => b.callback_data)).not.toContain('gm:g1');
  c = ctx('g1', []); await h.memOpen(c); expect(c.editMessageText.mock.calls[0][0]).toMatch(/ruxsat/);
});
test("ro'yxat: guruhdagilar tepada, kutayotgan ko'rinmaydi; bosish qo'shadi va chiqaradi", async () => {
  let c = ctx('g1'); await h.memOpen(c); expect(rows(c).slice(0, 2).map((b) => b.text)).toEqual(['✅ Vali', '➕ Ali']); expect(rows(c)).toHaveLength(3);
  c = ctx('1'); await h.memToggle(c); expect(G.setMember).toHaveBeenLastCalledWith('g1', 'a', true); expect(rows(c)[1].text).toBe('✅ Ali');
  c = ctx('1'); await h.memToggle(c); expect(G.setMember).toHaveBeenLastCalledWith('g1', 'a', false);
  G.setMember.mockRejectedValueOnce(new Error('uzildi')); c = ctx('1'); await h.memToggle(c); expect(c.answerCbQuery).toHaveBeenCalledWith('Saqlanmadi, qayta bosing'); expect(c.editMessageText).not.toHaveBeenCalled();
});
