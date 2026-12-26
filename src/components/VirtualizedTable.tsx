import { Virtuoso } from 'react-virtuoso';
import { Box, Text, useColorModeValue } from '@chakra-ui/react';

interface VirtualizedTableProps {
    data: any[];
    /** Columnas a mostrar y el título de cada una. Sin esto se muestran todas. */
    columnLabels?: Record<string, string>;
}

/**
 * Función que renderiza una tabla virtualizada usando react-virtuoso y Chakra UI.
 * @param param0 Props que incluyen los datos a mostrar.
 * @returns Componente de tabla virtualizada.
 */
export const VirtualizedTable = ({ data, columnLabels }: VirtualizedTableProps) => {
    // Colores
    const headerBg = useColorModeValue('gray.100', 'gray.700');
    const rowBg = useColorModeValue('white', 'gray.800');
    const hoverBg = useColorModeValue('gray.50', 'whiteAlpha.100');
    const borderColor = useColorModeValue('gray.200', 'gray.600');
    const textColor = useColorModeValue('gray.700', 'gray.200');

    // 1. Validación de datos
    if (!data || data.length === 0) {
        return (
            <Box p={10} textAlign="center" borderWidth="1px" borderRadius="xl" borderStyle="dashed">
                <Text color="gray.500">Sin datos para mostrar</Text>
            </Box>
        );
    }

    // 2. Configuración de columnas
    const columns = columnLabels ? Object.keys(columnLabels) : Object.keys(data[0]).filter(k => k !== "");
    const COLUMN_WIDTH = 170; 
    const totalWidth = columns.length * COLUMN_WIDTH;

    // 3. Renderizador de Fila (Row)
    const rowContent = (index: number) => {
        const row = data[index];
        if (!row) return null;

        return (
            <Box
                display="flex"
                alignItems="center"
                bg={rowBg}
                borderBottom="1px solid"
                borderColor={borderColor}
                _hover={{ bg: hoverBg }}
                h="40px"
                minWidth={`${totalWidth}px`} 
            >
                {columns.map((col) => (
                    <Box
                        key={`${index}-${col}`}
                        w={`${COLUMN_WIDTH}px`}
                        minW={`${COLUMN_WIDTH}px`}
                        p={2}
                        overflow="hidden"
                        whiteSpace="nowrap"
                        textOverflow="ellipsis"
                        borderRight="1px solid"
                        borderColor="transparent" 
                    >
                        <Text fontSize="sm" color={textColor}>
                            {row[col] !== null && typeof row[col] === 'object'
                                ? JSON.stringify(row[col]) 
                                : String(row[col] ?? '')}
                        </Text>
                    </Box>
                ))}
            </Box>
        );
    };

    return (
        <Box 
            h="500px"
            w="100%" 
            borderWidth="1px" 
            borderRadius="xl" 
            overflow="hidden" 
            boxShadow="md"
            bg={rowBg}
            display="flex"
            flexDirection="column"
        >
            {/* Encabezado y filas comparten el scroll horizontal para que no se desalineen */}
            <Box flex="1" minH={0} overflowX="auto" overflowY="hidden">
                <Box minW={`${totalWidth}px`} h="100%" display="flex" flexDirection="column">
                    {/* --- HEADER (Fijo arriba) --- */}
                    <Box display="flex" bg={headerBg} borderBottom="2px solid" borderColor={borderColor} flexShrink={0}>
                        {columns.map((col) => (
                            <Box
                                key={col}
                                w={`${COLUMN_WIDTH}px`}
                                minW={`${COLUMN_WIDTH}px`}
                                p={3}
                                fontWeight="bold"
                                fontSize="xs"
                                color="gray.500"
                                borderRight="1px solid"
                                borderColor={borderColor}
                                overflow="hidden"
                                whiteSpace="nowrap"
                                textOverflow="ellipsis"
                                title={columnLabels?.[col] ?? col}
                            >
                                {columnLabels?.[col] ?? col}
                            </Box>
                        ))}
                    </Box>

                    {/* --- BODY (Virtualizado con react-virtuoso) --- */}
                    <Box flex="1" minH={0}>
                        <Virtuoso
                            style={{ height: '100%', width: '100%' }}
                            totalCount={data.length}
                            itemContent={rowContent}
                            overscan={20}
                        />
                    </Box>
                </Box>
            </Box>

            {/* Footer */}
            <Box p={1} bg={headerBg} borderTopWidth="1px" textAlign="right" flexShrink={0}>
                <Text fontSize="xs" color="gray.500" mr={2}>
                    {data.length.toLocaleString()} filas
                </Text>
            </Box>
        </Box>
    );
};
