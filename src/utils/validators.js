const validateEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

const validatePhoneNumber = (phone) => {
  // O'zbekiston raqami: +998901234567 yoki 901234567
  const phoneRegex = /^(\+?998)?[0-9]{9}$/;
  return phoneRegex.test(phone);
};

// "+998 90 123-45-67", "90 123 45 67", "998901234567" -> "+998901234567".
// Tushunarsiz bo'lsa null.
const normalizePhone = (phone) => {
  let digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.length === 9) digits = '998' + digits;
  if (digits.length < 10 || digits.length > 15) return null;
  return '+' + digits;
};

const validateUsername = (username) => {
  // Username: 3-20 belgi, faqat harflar, raqamlar va _
  const usernameRegex = /^[a-zA-Z0-9_]{3,20}$/;
  return usernameRegex.test(username);
};

const validateRating = (rating) => {
  return typeof rating === 'number' && rating >= 0 && rating <= 3000;
};

module.exports = {
  validateEmail,
  validatePhoneNumber,
  normalizePhone,
  validateUsername,
  validateRating
};
