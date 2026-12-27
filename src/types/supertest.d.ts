declare module 'supertest' {
  import { Agent } from 'http';
  import { Server } from 'http';

  namespace supertest {
    interface Test {
      (server: Server | string): Test;
      get(path: string): Test;
      post(path: string): Test;
      put(path: string): Test;
      patch(path: string): Test;
      delete(path: string): Test;
      head(path: string): Test;
      send(body?: any): Test;
      type(type: string): Test;
      set(field: string, value?: string): Test;
      auth(user: string, pass: string): Test;
      withCredentials(): Test;
      expect(status: number): Test;
      expect(body: any): Test;
      expect(callback: (res: Response) => void): Test;
      then<T1 = any, T2 = any>(onfulfilled?: (res: Response) => T1, onrejected?: (err: any) => T2): Promise<T1 | T2>;
      end(callback: (err: any, res: Response) => void): Test;
    }

    interface Response {
      body: any;
      status: number;
      statusCode: number;
      headers: any;
      text: string;
    }

    const request: (server: Server | string) => Test;
    export default request;
  }
}
