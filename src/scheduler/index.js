const { registerTask } = require('../config/scheduler');
const sendReminders = require('./tasks/sendReminders');
const updateStats = require('./tasks/updateStats');
const weeklyReport = require('./tasks/weeklyReport');
const checkOverdueHomework = require('./tasks/checkOverdueHomework');
const updateWeakAreas = require('./tasks/updateWeakAreas');
const logger = require('../utils/logger');

const startScheduler = () => {
  try {
    logger.info('Scheduler ishga tushyapti...');
    
    // Har 5 daqiqada: 10–15 daqiqadan keyin boshlanadigan darslar uchun eslatma
    registerTask('*/5 * * * *', 'Send Reminders', sendReminders);
    
    // Har kuni 23:00-da statistika yangilash
    registerTask('0 23 * * *', 'Update Stats', updateStats);
    
    // Har juma 18:00-da haftalik hisobot yubor
    registerTask('0 18 * * 5', 'Weekly Report', weeklyReport);
    
    // Har yakshanba 19:00 (Toshkent): ota-onalarga haftalik hisobot (faqat "Roziman" bosgan va ustoz tasdiqlaganlarga)
    registerTask('0 19 * * 0', 'Parent Reports', () => require('../services/parentReport').sendWeekly());

    // Har 6 soatda o'tib ketgan vazifalarni tekshir
    registerTask('0 */6 * * *', 'Check Overdue Homework', checkOverdueHomework);
    
    // Har kuni 20:00-da zaif tomonlarni yangilash
    registerTask('0 20 * * *', 'Update Weak Areas', updateWeakAreas);
    
    // Har daqiqada: guruh darslari eslatmalari (ertalab, ustozga 10 daq., o'quvchilarga 5 daq. oldin)
    registerTask('* * * * *', 'Group Reminders', require('./tasks/groupReminders'), { quiet: true });

    // Har 30 daqiqada: 24 soatdan oshgan himoyalangan videolarni chatdan o'chirish
    registerTask('*/30 * * * *', 'Cleanup Videos', require('../services/school').cleanupDeliveries);
    registerTask('20 4 * * *', 'Dars yozuvlari muddati', require('../class/yozuv').cleanup);

    logger.success('✅ Scheduler ishga tushdi');
  } catch (error) {
    logger.error(`Scheduler xatosi: ${error.message}`);
  }
};

module.exports = { startScheduler };
