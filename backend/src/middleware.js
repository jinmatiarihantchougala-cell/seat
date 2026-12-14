import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { Admin } from './models.js';

export async function requireAdmin(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ message: 'Administrator sign-in is required.' });
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Your session has expired. Please sign in again.' });
  }
  try {
    const admin = await Admin.findById(payload.sub).select('_id name email');
    if (!admin) return res.status(401).json({ message: 'This administrator account is no longer available.' });
    req.admin = admin;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function notFound(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.path}` });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error?.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0] || 'record';
    return res.status(409).json({ message: `A record with this ${field} already exists.` });
  }
  if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError) {
    const details = error.errors ? Object.values(error.errors).map((item) => item.message) : [];
    return res.status(400).json({ message: details[0] || 'The supplied identifier or value is invalid.', details });
  }
  if (error?.name === 'JsonWebTokenError' || error?.name === 'TokenExpiredError') {
    return res.status(401).json({ message: 'Please sign in again.' });
  }
  console.error(error);
  return res.status(error.status || 500).json({ message: error.status ? error.message : 'An unexpected server error occurred.' });
}
