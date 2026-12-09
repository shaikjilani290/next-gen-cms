import "reflect-metadata";

const IS_PUBLIC_KEY = "yrcms:isPublic";

type AnyDecorator = <TFunction extends Function>(target: TFunction) => TFunction | void;

/** Marks a controller or route as reachable without an access token. */
export function Public(): AnyDecorator & MethodDecorator & ClassDecorator {
  return (target: object, key?: string | symbol, descriptor?: unknown): void => {
    if (descriptor && typeof descriptor === "object" && "value" in descriptor) {
      Reflect.defineMetadata(IS_PUBLIC_KEY, true, (descriptor as { value: object }).value);
      return;
    }
    Reflect.defineMetadata(IS_PUBLIC_KEY, true, target);
  };
}

export function isPublic(target: object): boolean {
  return Boolean(Reflect.getMetadata(IS_PUBLIC_KEY, target));
}
