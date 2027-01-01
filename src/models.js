const mongoose = require('mongoose');
const { Schema } = mongoose;
const { ObjectId } = Schema.Types;

const User = mongoose.model('User', new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  name: String,
  role: { type: String, enum: ['player', 'referee', 'organizer', 'admin'], default: 'player' },
  // Accounts from the time when anyone could register as admin do not have this
  // flag, and cannot sign in until an admin creates them again.
  active: { type: Boolean, default: false },
  tokenVersion: { type: Number, default: 0 },
  // Hash of the ADMIN_PASSWORD setting that was last applied to this account.
  bootstrapHash: String,
  createdAt: { type: Date, default: Date.now }
}));

const Tournament = mongoose.model('Tournament', new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, trim: true, maxlength: 2000 },
  venue: { type: String, trim: true, maxlength: 200 },
  format: { type: String, enum: ['7-a-side', '10-a-side', '15-a-side'], default: '7-a-side' },
  status: { type: String, enum: ['draft', 'registration', 'active', 'completed'], default: 'draft' },
  bracketType: { type: String, enum: ['pools', 'league', 'knockout'], default: 'pools' },
  poolCount: { type: Number, min: 2, max: 8, default: 2 },
  qualifiersPerPool: { type: Number, min: 1, max: 4, default: 2 },
  thirdPlace: { type: Boolean, default: true },
  maxTeams: { type: Number, min: 2, max: 64, default: 16 },
  startDate: Date,
  endDate: Date,
  dayStart: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: '09:00' },
  dayEnd: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: '18:00' },
  matchMinutes: { type: Number, min: 5, max: 120, default: 15 },
  breakMinutes: { type: Number, min: 0, max: 60, default: 5 },
  pitches: { type: [String], default: ['Pitch 1'] },
  createdBy: { type: ObjectId, ref: 'User' },
  // Logos are kept small and are loaded only when they are asked for.
  sponsors: {
    type: [{ _id: false, name: { type: String, trim: true, maxlength: 80 }, url: String, logo: String }],
    select: false
  }
}, { timestamps: true }));

const Team = mongoose.model('Team', new Schema({
  tournamentId: { type: ObjectId, ref: 'Tournament', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  state: { type: String, trim: true, maxlength: 80 },
  contactPerson: { type: String, trim: true, maxlength: 120 },
  email: { type: String, trim: true, maxlength: 200 },
  phone: { type: String, trim: true, maxlength: 40 },
  squad: [{ _id: false, name: { type: String, trim: true, maxlength: 80 }, number: Number }],
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  // When the person who registered agreed to the privacy notice, and said the players agreed.
  consentAt: Date,
  playersConsentAt: Date
}, { timestamps: true }));

// Where a knockout place comes from: the winner or loser of a match, or a pool rank.
const source = {
  _id: false,
  type: { type: String, enum: ['winner', 'loser', 'pool'] },
  code: String,
  pool: String,
  rank: Number
};

const Match = mongoose.model('Match', new Schema({
  tournamentId: { type: ObjectId, ref: 'Tournament', index: true },
  code: String,
  stage: { type: String, enum: ['league', 'pool', 'knockout'], default: 'league' },
  pool: String,
  round: Number,
  roundName: String,
  homeTeamId: { type: ObjectId, ref: 'Team', default: null },
  awayTeamId: { type: ObjectId, ref: 'Team', default: null },
  homeTeamName: String,
  awayTeamName: String,
  homeSource: { type: new Schema(source), default: null },
  awaySource: { type: new Schema(source), default: null },
  homeScore: { type: Number, default: 0 },
  awayScore: { type: Number, default: 0 },
  homeTries: { type: Number, default: 0 },
  awayTries: { type: Number, default: 0 },
  winner: { type: String, enum: ['home', 'away', 'draw', null], default: null },
  status: { type: String, enum: ['scheduled', 'live', 'completed'], default: 'scheduled' },
  startTime: Date,
  startedAt: Date,
  pitch: String,
  refereeId: { type: ObjectId, ref: 'User', default: null },
  events: [{
    type: { type: String },
    team: { type: String, enum: ['home', 'away'] },
    player: { type: String, trim: true, maxlength: 80 },
    minute: Number,
    timestamp: { type: Date, default: Date.now }
  }]
}, { timestamps: true }));

module.exports = { User, Tournament, Team, Match };
