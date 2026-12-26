import { useState } from 'react';
import { Box, Select, HStack, Button, FormControl, FormLabel, VStack } from '@chakra-ui/react';
import {
    AGGREGATIONS, isAdditive, isNumeric, needsMetric,
    type AggregateRequest, type Aggregation, type ChartType, type Column
} from '../core/query/aggregate';

export type BuilderSelection = Omit<AggregateRequest, 'fileName'>;

interface QueryBuilderProps {
    columns: Column[];
    onCalculate: (selection: BuilderSelection) => void;
    isLoading?: boolean;
}

/**
 * Función que renderiza un constructor de queries para análisis de datos.
 * @param param0 Props que incluyen las columnas del archivo, la función que recibe la selección y el estado de carga.
 * @returns Componente del constructor de queries.
 */
export const QueryBuilder = ({ columns, onCalculate, isLoading }: QueryBuilderProps) => {
    const [dimensionName, setDimensionName] = useState('');
    const [metric, setMetric] = useState('');
    const [agg, setAgg] = useState<Aggregation>('SUM');
    const [chartType, setChartType] = useState<ChartType>('bar');

    // Los valores únicos se pueden contar en cualquier columna; el resto necesita números.
    const metricColsFor = (operation: Aggregation) =>
        operation === 'COUNT_DISTINCT' ? columns : columns.filter(c => isNumeric(c.type));
    const metricCols = metricColsFor(agg);

    const dimension = columns.find(c => c.name === dimensionName);
    const isComplete = !!dimension && (!needsMetric(agg) || !!metric);

    const handleAggChange = (next: Aggregation) => {
        setAgg(next);
        if (!metricColsFor(next).some(c => c.name === metric)) setMetric('');
    };

    const handleChartTypeChange = (next: ChartType) => {
        setChartType(next);
        if (next === 'pie' && !isAdditive(agg)) handleAggChange('SUM');
    };

    const handleCalculate = () => {
        if (!dimension || !isComplete) return;
        onCalculate({ dimension, metric: needsMetric(agg) ? metric : undefined, agg, chartType });
    };

    return (
        <Box borderWidth="1px" borderRadius="xl" p={5} boxShadow="sm" bg="whiteAlpha.50">
            <VStack spacing={4} align="stretch">
                <HStack spacing={4} align="end" wrap="wrap">
                    
                    <FormControl w="160px">
                        <FormLabel fontSize="xs" color="gray.400">Tipo de Gráfico</FormLabel>
                        <Select value={chartType} onChange={(e) => handleChartTypeChange(e.target.value as ChartType)}>
                            <option value="bar">📊 Barras</option>
                            <option value="line">📈 Líneas</option>
                            <option value="area">🗻 Área</option>
                            <option value="pie">🍰 Pastel</option>
                        </Select>
                    </FormControl>

                    <FormControl w="200px">
                        <FormLabel fontSize="xs" color="gray.400">Agrupar por (X)</FormLabel>
                        <Select placeholder="Categoría..." value={dimensionName} onChange={(e) => setDimensionName(e.target.value)}>
                            {columns.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                        </Select>
                    </FormControl>

                    <FormControl w="180px">
                        <FormLabel fontSize="xs" color="gray.400">Métrica / Operación</FormLabel>
                        <Select value={agg} onChange={(e) => handleAggChange(e.target.value as Aggregation)}>
                            {(Object.keys(AGGREGATIONS) as Aggregation[]).map(key => (
                                <option key={key} value={key} disabled={chartType === 'pie' && !isAdditive(key)}>
                                    {AGGREGATIONS[key]}
                                </option>
                            ))}
                        </Select>
                    </FormControl>

                    <FormControl w="200px">
                        <FormLabel fontSize="xs" color="gray.400">Columna de Valor (Y)</FormLabel>
                        <Select
                            placeholder={needsMetric(agg) ? 'Columna...' : 'No hace falta'}
                            value={metric}
                            onChange={(e) => setMetric(e.target.value)}
                            isDisabled={!needsMetric(agg)}
                        >
                            {metricCols.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                        </Select>
                    </FormControl>

                    <Button colorScheme="teal" onClick={handleCalculate} isLoading={isLoading} isDisabled={!isComplete}>
                        Calcular
                    </Button>
                </HStack>
            </VStack>
        </Box>
    );
};
