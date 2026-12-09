import "reflect-metadata";
import "../load-env";
import { DataSource } from "typeorm";
import { ormOptions } from "./typeorm.config";

/** DataSource consumed by the TypeORM CLI (migrations) and by scripts. */
export default new DataSource(ormOptions());
