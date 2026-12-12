const jwt = require('jsonwebtoken');

function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để tiếp tục.' });
  }

  jwt.verify(token, process.env.JWT_SECRET || 'EcoBusSuperSecretKey2026ServiceOrientedArch!@', (error, user) => {
    if (error) {
      return res.status(403).json({ success: false, message: 'Mã xác thực không hợp lệ hoặc đã hết hạn.' });
    }
    req.user = user;
    next();
  });
}

function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return next();

  jwt.verify(token, process.env.JWT_SECRET || 'EcoBusSuperSecretKey2026ServiceOrientedArch!@', (error, user) => {
    if (!error && user) {
      req.user = user;
    }
    next();
  });
}

function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    const role = String(req.user?.role || '').toUpperCase();
    if (!allowedRoles.map(value => String(value).toUpperCase()).includes(role)) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập chức năng này.' });
    }
    next();
  };
}

const normalizeKey = (k) => String(k || '').trim().replace(/#$/, '');

function authenticateInternalOrAdmin(req, res, next) {
  const internalKey = req.headers['x-internal-key'];
  const expectedKey = process.env.INTERNAL_SERVICE_KEY || 'EcoBusInternalServiceSecret2026!@';
  if (internalKey && normalizeKey(internalKey) === normalizeKey(expectedKey)) {
    req.isInternalService = true;
    return next();
  }

  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ success: false, message: 'API nội bộ yêu cầu x-internal-key hoặc quyền ADMIN!' });
  }

  jwt.verify(token, process.env.JWT_SECRET || 'EcoBusSuperSecretKey2026ServiceOrientedArch!@', (error, user) => {
    if (error || !user || String(user.role || '').toUpperCase() !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Chỉ dịch vụ nội bộ hoặc Quản trị viên (ADMIN) mới có quyền gửi thông báo này!' });
    }
    req.user = user;
    return next();
  });
}

module.exports = { authenticateToken, optionalAuth, authorizeRoles, authenticateInternalOrAdmin };
