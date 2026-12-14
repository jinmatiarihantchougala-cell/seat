import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { Admin } from './models.js';

if (!process.env.MONGODB_URI || !process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD || !process.env.JWT_SECRET) {
  throw new Error('Set MONGODB_URI, JWT_SECRET, ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env.');
}
if (process.env.ADMIN_PASSWORD.length < 12) throw new Error('ADMIN_PASSWORD must contain at least 12 characters.');

await mongoose.connect(process.env.MONGODB_URI);
const email = process.env.ADMIN_EMAIL.toLowerCase();
const existing = await Admin.findOne({ email });
if (existing) {
  console.error(`An administrator already exists for ${email}; no password was changed.`);
  await mongoose.disconnect();
  process.exitCode = 1;
} else {
  await Admin.create({
    name: process.env.ADMIN_NAME || 'Administrator',
    email,
    passwordHash: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12),
  });
  console.log(`Created administrator ${email}.`);
  await mongoose.disconnect();
}
