type LogMessageType = undefined | null | 'warning' | 'error'
type LogMessage = [Date, string, LogMessageType]
type LogFn = (s: string) => void;
type PromiseFn<T = any> = (a: T | PromiseLike<T> | unknown | PromiseLike<any>) => any
interface MspData {
    type: 'bf' | 'qs' | 'kiss' | 'inav' | 'ardu' | 'fettec' | 'emuf' | null,
    protocol_version: number
    api_version: string,
    batteryData: {
        cellCount: number,
        capacity: number,
        voltage: number,
        drawn: number,
        amps: number
    } | null,
    motorCount: number
}

interface FourWayResponse {
    command: number;
    address: number;
    ack: number;
    checksum: number;
    params: Uint8Array;
}

type SettingsType = 'select' | 'bool' | 'string' | 'number' | 'rtttl';
type SettingsSelectOptionsType = { label: string, value: number, disabled?: boolean };

interface HexData {
    address: number,
    bytes: number,
    data: number[]
}

interface Hex {
    data: HexData[],
    endOfFile: boolean,
    bytes: number,
    startLinearAddress: number
}

interface BlobFolderFile {
    name: string;
    url: string;
    downloadUrl?: string;
}

interface BlobFolder {
    name: string,
    files: BlobFolderFile[],
    children: BlobFolder[]
}

type AmjType = {
    type: 'bl_update' | 'fw_update',
    githash: string,
    version: string,
    // AM32 MCU family, eg F051 or L431
    mcuType: string,
    // the pin the bootloader listens on, eg PA2
    pin: 'PA2' | 'PB4' | string,
    // build target tag for a per-board build, eg TBS16SL4
    target?: string,
    flashSize?: string,
    /*
      a transition updater installs a 16k DroneCAN bootloader from a legacy
      4k bootloader, so it is flashed over the application rather than
      needing the CAN bootloader to already be there
     */
    transition?: boolean,
    hex: string
};

type CacheEntry = {
    name: string,
    url: string
};

interface Sponsor {
    id: string;
    name: string;
    image: string;
    url: string;
    class: string;
    hideAfter: string | null;
    createdAt: string;
    updatedAt: string;
}

interface User {
    id: string;
    username: string;
    email: string | null;
    role: string;
    active: boolean;
    createdAt: Date;
    updatedAt: Date;
}

declare module 'bluejay-rtttl-parse' {
    // biome-ignore lint/complexity/noStaticOnlyClass: <explanation>
    export default class Rtttl {
        static fromBluejayStartupMelody(startUpMelody: Uint8Array, name?: string): string;
        static toBluejayStartupMelody(rtttl: string, length?: number): {
            data: Uint8Array,
            errorCodes: number[]
        };
    }
};

declare module 'vue-matomo';
