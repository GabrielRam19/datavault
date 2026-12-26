import { useState, useRef } from 'react';
import { 
  ChakraProvider, 
  Box, 
  Container, 
  Heading, 
  VStack, 
  Text, 
  useToast, 
  Tabs, 
  TabList, 
  TabPanels, 
  Tab, 
  TabPanel, 
  IconButton, 
  Alert,
  AlertIcon,
  useDisclosure
} from '@chakra-ui/react';
import { HelpCircle} from 'lucide-react'; 

import theme from './theme'; 
import { useDuckDB } from './hooks/useDuckDB';
import { FileUploader } from './components/FileUploader';
import { VirtualizedTable } from './components/VirtualizedTable';
import { QueryBuilder, type BuilderSelection } from './components/QueryBuilder';
import { DataChart } from './components/DataChart';
import { SQLEditor } from './components/SQLEditor';
import { ExportBar } from './components/ExportBar';
import { prepareFile } from './utils/fileParser';
import {
    buildAggregateQuery, metricLabel, quoteLiteral, truncationNotice,
    type ChartType, type Column
} from './core/query/aggregate';
import { CSVDownloadButton } from './components/CSVDownloadButton';
import { UserManual } from './components/UserManual'; 

interface Dataset {
    /** Cambia con cada carga, aunque el archivo se llame igual: reinicia los formularios. */
    loadId: number;
    fileName: string;
    columns: Column[];
}

interface ChartResult {
    rows: any[];
    type: ChartType;
    label: string;
    notice: string | null;
    columnLabels: Record<string, string>;
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

function App() {
    const [dataset, setDataset] = useState<Dataset | null>(null);
    // Cada pestaña guarda su propio resultado: una consulta SQL no siempre se puede graficar.
    const [chartResult, setChartResult] = useState<ChartResult | null>(null);
    const [sqlRows, setSqlRows] = useState<any[]>([]);
    const [tab, setTab] = useState(0);
    const [loadingFile, setLoadingFile] = useState<string | null>(null);
    const [isQuerying, setIsQuerying] = useState(false);

    // Estado para controlar el Manual de Usuario
    const { isOpen, onOpen, onClose } = useDisclosure(); 

    const { isReady, error: engineError, uploadFile, runQuery } = useDuckDB();
    const toast = useToast();
    const chartContainerRef = useRef<HTMLDivElement>(null);

    /**
     * Función para manejar la selección y procesamiento del archivo subido.
     * @param file Archivo seleccionado por el usuario.
     */
    const handleFile = async (file: File) => {
        setLoadingFile(file.name);
        try {
            const processedFile = await prepareFile(file);
            const rawColumns = await uploadFile(processedFile);
            const columns = rawColumns.map((col: any) => ({ name: col.column_name, type: col.column_type }));

            setDataset(prev => ({ loadId: (prev?.loadId ?? 0) + 1, fileName: processedFile.name, columns }));
            // Los resultados anteriores eran de otro archivo
            setChartResult(null);
            setSqlRows([]);

            toast({ title: "Archivo cargado", description: `${file.name}: ${columns.length} columnas`, status: "success" });
        } catch (err) {
            console.error(err);
            toast({ title: "No se pudo leer el archivo", description: errorMessage(err), status: "error" });
        } finally {
            setLoadingFile(null);
        }
    };

    /**
     * Función para ejecutar una consulta mostrando el estado de carga y los errores.
     * @returns Las filas, o null si la consulta falló.
     */
    const execute = async (sql: string) => {
        setIsQuerying(true);
        try {
            return await runQuery(sql);
        } catch (err) {
            toast({ title: "Error SQL", description: errorMessage(err), status: "error" });
            return null;
        } finally {
            setIsQuerying(false);
        }
    };

    const handleCalculate = async (selection: BuilderSelection) => {
        const request = { ...selection, fileName: dataset!.fileName };
        const rows = await execute(buildAggregateQuery(request));
        if (!rows) return;

        if (request.chartType === 'pie' && rows.some(row => row.value < 0)) {
            toast({
                title: "Este resultado no se puede mostrar como pastel",
                description: "Hay valores negativos. Prueba con barras.",
                status: "warning"
            });
            return;
        }

        const label = metricLabel(request.agg, request.metric);
        setChartResult({
            rows,
            type: request.chartType,
            label,
            notice: truncationNotice(request, rows[0]?.grupos ?? 0),
            columnLabels: { name: request.dimension.name, value: label }
        });
    };

    const handleRunSQL = async (sql: string) => {
        const rows = await execute(sql);
        if (rows) setSqlRows(rows);
    };

    const isBusy = isQuerying || loadingFile !== null;
    const uploaderStatus = loadingFile
        ? `Leyendo ${loadingFile}…`
        : !isReady && !engineError ? 'Preparando el motor de datos…' : null;

    return (
        <ChakraProvider theme={theme}>
            <Box minH="100vh" p={8} bg="gray.50" _dark={{ bg: 'gray.900' }}>
                <Container maxW="container.xl">
                    <VStack gap={6} align="stretch">
                        
                        {/* HEADER CON BOTÓN DE AYUDA */}
                        <Box textAlign="center" mb={4} position="relative">
                            <Heading size="2xl" bgGradient="linear(to-r, teal.400, purple.500)" bgClip="text">
                                DataVault Pro
                            </Heading>
                            <Text color="gray.500">Analítica Comercial Multiformato</Text>

                            {/* BOTÓN FLOTANTE PARA EL MANUAL */}
                            <Box position="absolute" top={0} right={0}>
                                <IconButton 
                                    aria-label="Abrir Manual"
                                    icon={<HelpCircle />} 
                                    colorScheme="teal" 
                                    variant="ghost" 
                                    size="lg"
                                    onClick={onOpen} 
                                />
                                <Text fontSize="xs" color="teal.500" fontWeight="bold">Ayuda</Text>
                            </Box>
                        </Box>

                        {engineError && (
                            <Alert status="error" borderRadius="md">
                                <AlertIcon />
                                No se pudo iniciar el motor de datos. Revisa tu conexión y recarga la página. ({engineError})
                            </Alert>
                        )}

                        <FileUploader onFileSelected={handleFile} isDisabled={!isReady || isBusy} status={uploaderStatus} />

                        {dataset && (
                            <Box key={dataset.loadId}>
                                <Tabs variant="soft-rounded" colorScheme="purple" mt={4} index={tab} onChange={setTab} isLazy lazyBehavior="keepMounted">
                                    <TabList mb={4} justifyContent="center">
                                        <Tab>📊 Constructor Visual</Tab>
                                        <Tab>🛠️ Editor SQL</Tab>
                                    </TabList>

                                    <TabPanels>
                                        <TabPanel px={0}>
                                            <QueryBuilder 
                                                columns={dataset.columns} 
                                                onCalculate={handleCalculate}
                                                isLoading={isQuerying}
                                            />
                                            
                                            <Box ref={chartContainerRef}>
                                                 {chartResult && (
                                                    <DataChart
                                                        data={chartResult.rows}
                                                        type={chartResult.type}
                                                        label={chartResult.label}
                                                        notice={chartResult.notice}
                                                    />
                                                 )}
                                            </Box>

                                            <ExportBar 
                                                data={chartResult?.rows ?? []} 
                                                chartRef={chartContainerRef} 
                                                fileName={dataset.fileName}
                                                columnLabels={chartResult?.columnLabels}
                                            />
                                        </TabPanel>

                                        <TabPanel px={0}>
                                            <VStack align="stretch" spacing={4}>
                                                
                                                <SQLEditor 
                                                    onRunQuery={handleRunSQL}
                                                    isLoading={isQuerying}
                                                    defaultValue={`SELECT * FROM ${quoteLiteral(dataset.fileName)} LIMIT 20;`}
                                                />

                                                <Box display="flex" justifyContent="flex-end">
                                                    <CSVDownloadButton 
                                                        data={sqlRows} 
                                                        fileName="resultado_sql" 
                                                        isDisabled={sqlRows.length === 0}
                                                    />
                                                </Box>

                                            </VStack>
                                        </TabPanel>
                                    </TabPanels>
                                </Tabs>

                                <Text mt={8} mb={2} fontWeight="bold" fontSize="sm" color="gray.500">
                                    VISTA DE DATOS DETALLADA
                                </Text>
                                <Box bg="white" _dark={{ bg: 'gray.800' }} p={1} borderRadius="xl" boxShadow="sm">
                                    {tab === 0
                                        ? <VirtualizedTable data={chartResult?.rows ?? []} columnLabels={chartResult?.columnLabels} />
                                        : <VirtualizedTable data={sqlRows} />}
                                </Box>
                            </Box>
                        )}

                        {/* COMPONENTE DEL MANUAL (Invisible hasta que se abre) */}
                        <UserManual isOpen={isOpen} onClose={onClose} />

                        {/* --- COPYRIGHT FOOTER --- */}
                        <Box as="footer" textAlign="center" pt={10} pb={4} borderTopWidth="1px" borderColor="gray.200" mt={10}>
                            <Text fontSize="sm" color="gray.500">
                                © {new Date().getFullYear()} <b>Gabriel Ramirez</b>. All rights reserved.
                            </Text>
                            <Text fontSize="xs" color="gray.400" mt={1}>
                                Built with React, DuckDB & Chakra UI.
                            </Text>
                        </Box>

                    </VStack>
                </Container>
            </Box>
        </ChakraProvider>
    );
}

export default App;
