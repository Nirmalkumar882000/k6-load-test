/**
 * Optional NestJS + TypeORM Connection Pool Metrics Integration
 * Drop into your NestJS application to expose /metrics (Prometheus text format)
 * and /health/db-pool (JSON) for Grafana & K6 reporting.
 */
import { Injectable, Controller, Get, Header } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class TypeOrmMetricsService {
  private queryErrorsTotal = 0;
  private connectionErrorsTotal = 0;

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  recordQueryError() {
    this.queryErrorsTotal += 1;
  }

  recordConnectionError() {
    this.connectionErrorsTotal += 1;
  }

  getPoolSnapshot() {
    // node-postgres Pool instance lives on driver.master
    const driver: any = this.dataSource.driver;
    const pool = driver?.master;

    if (!pool) {
      return {
        available: false,
        totalConnections: 0,
        idleConnections: 0,
        waitingRequests: 0,
        maxConnections: 0,
        queryErrorsTotal: this.queryErrorsTotal,
        connectionErrorsTotal: this.connectionErrorsTotal,
      };
    }

    return {
      available: true,
      totalConnections: pool.totalCount ?? 0,
      idleConnections: pool.idleCount ?? 0,
      waitingRequests: pool.waitingCount ?? 0,
      maxConnections: pool.options?.max ?? 0,
      connectionTimeoutMs: pool.options?.connectionTimeoutMillis ?? 0,
      queryErrorsTotal: this.queryErrorsTotal,
      connectionErrorsTotal: this.connectionErrorsTotal,
    };
  }

  toPrometheusText(): string {
    const s = this.getPoolSnapshot();
    return [
      '# HELP typeorm_pool_total_connections Total connections in TypeORM pg pool',
      '# TYPE typeorm_pool_total_connections gauge',
      `typeorm_pool_total_connections ${s.totalConnections}`,
      '# HELP typeorm_pool_idle_connections Idle connections in TypeORM pg pool',
      '# TYPE typeorm_pool_idle_connections gauge',
      `typeorm_pool_idle_connections ${s.idleConnections}`,
      '# HELP typeorm_pool_waiting_requests Requests waiting for a TypeORM pg connection',
      '# TYPE typeorm_pool_waiting_requests gauge',
      `typeorm_pool_waiting_requests ${s.waitingRequests}`,
      '# HELP typeorm_pool_max_connections Configured max connections in TypeORM pg pool',
      '# TYPE typeorm_pool_max_connections gauge',
      `typeorm_pool_max_connections ${s.maxConnections}`,
      '# HELP typeorm_query_errors_total Total TypeORM query failures',
      '# TYPE typeorm_query_errors_total counter',
      `typeorm_query_errors_total ${s.queryErrorsTotal}`,
      '# HELP typeorm_connection_errors_total Total TypeORM connection acquisition errors',
      '# TYPE typeorm_connection_errors_total counter',
      `typeorm_connection_errors_total ${s.connectionErrorsTotal}`,
    ].join('\n');
  }
}

@Controller('metrics')
export class TypeOrmMetricsController {
  constructor(private readonly metricsService: TypeOrmMetricsService) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4')
  getPrometheusMetrics(): string {
    return this.metricsService.toPrometheusText();
  }

  @Get('db-pool')
  getPoolJson() {
    return this.metricsService.getPoolSnapshot();
  }
}
