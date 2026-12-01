"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = void 0;
const node_path_1 = __importDefault(require("node:path"));
const client_1 = require("@prisma/client");
const defaultDbFile = node_path_1.default.resolve(__dirname, '../../prisma/parksmart.db').replace(/\\/g, '/');
const resolvedDbUrl = process.env.PRISMA_TEST_DB_URL || `file:${defaultDbFile}`;
if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL = resolvedDbUrl;
}
exports.prisma = new client_1.PrismaClient({
    datasources: {
        db: {
            url: resolvedDbUrl,
        },
    },
});
